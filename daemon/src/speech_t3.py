"""M3's T3 (Chatterbox multilingual's Llama, 520M) decoded faster, with the same sampling rules as T3.inference: bf16
weights, a static KV cache, and each token's whole step (embed, 30 layers, head, CFG, repetition penalty,
temperature, min_p, sampling) replayed as one CUDA graph, one per attention-length bucket. The plain graphs are made
at once (under a second, 1.4x faster than T3.inference); compiled ones (torch.compile, 2x) replace them bucket by
bucket between replies, once torch.compile's cache is filled. That is done by this file run on its own, in a
process of its own: torch.compile beside the voice in its process made it ten times slower and broke it (it patches
torch.nn.Module while it traces). The voice lab's fastt3.py (review/voice-speed)."""

import hashlib
import os

import torch
import torch.nn.functional as F
from transformers.models.llama.modeling_llama import apply_rotary_pos_emb

# a step attends over its bucket's length (masked past the tokens written): few graphs, little wasted attention
BUCKETS = (256, 384, 512, 768, 1024, 1536)


# a file in torch.compile's cache once this code was compiled there with this torch (its cache then holds it)
def filled():
    code = hashlib.sha1(open(__file__, "rb").read()).hexdigest()[:12]
    return os.path.join(os.environ.get("TORCHINDUCTOR_CACHE_DIR", "."), f"heybmo-t3-{torch.__version__}-{code}")


class GraphT3:
    def __init__(self, t3, dtype=torch.bfloat16):
        self.t3, self.dtype = t3, dtype
        tf = t3.tfmr
        tf.to(dtype)
        t3.speech_head.to(dtype)
        cfg = t3.cfg
        self.H, self.D, n = cfg.num_attention_heads, cfg.head_dim, cfg.num_hidden_layers
        dev = self.dev = t3.device
        size = (2, self.H, BUCKETS[-1], self.D)  # CFG: the conditioned and the unconditioned row
        self.K = [torch.zeros(size, device=dev, dtype=dtype) for _ in range(n)]
        self.V = [torch.zeros(size, device=dev, dtype=dtype) for _ in range(n)]
        cos, sin = tf.rotary_emb(torch.zeros(1, device=dev, dtype=dtype), torch.arange(BUCKETS[-1], device=dev)[None])
        self.cos, self.sin = cos[0].to(dtype), sin[0].to(dtype)
        self.sp_table = t3.speech_pos_emb.emb.weight
        # a step's state, in place: every graph reads and writes these same tensors
        self.tok = torch.zeros(1, 1, dtype=torch.long, device=dev)
        self.pos = torch.zeros(1, dtype=torch.long, device=dev)  # where the new token's K and V go
        self.sp = torch.zeros(1, dtype=torch.long, device=dev)  # its speech position
        self.mask = torch.full((1, 1, 1, BUCKETS[-1]), float("-inf"), device=dev, dtype=dtype)
        self.seen = torch.zeros(t3.hp.speech_tokens_dict_size, dtype=torch.bool, device=dev)
        self.cfgw, self.rep, self.temp, self.minp = (torch.zeros(1, device=dev) for _ in range(4))
        # the sampling's noise, drawn outside the graphs: a graph that draws it holds the CUDA generator
        self.noise = torch.ones(1, t3.hp.speech_tokens_dict_size, device=dev)
        self.graphs, self.compiled, self.pool, self.cstep = {}, {}, None, None

    # x (2, T, dim) through the layers; K and V written by write, attention over [0, kv_len)
    def layers(self, x, cos, sin, write, kv_len, mask=None, causal=False):
        B, T, _ = x.shape
        for i, layer in enumerate(self.t3.tfmr.layers):
            a = layer.self_attn
            r = layer.input_layernorm(x)
            q = a.q_proj(r).view(B, T, self.H, self.D).transpose(1, 2)
            k = a.k_proj(r).view(B, T, self.H, self.D).transpose(1, 2)
            v = a.v_proj(r).view(B, T, self.H, self.D).transpose(1, 2)
            q, k = apply_rotary_pos_emb(q, k, cos, sin)
            write(self.K[i], k)
            write(self.V[i], v)
            o = F.scaled_dot_product_attention(
                q, self.K[i][:, :, :kv_len], self.V[i][:, :, :kv_len], attn_mask=mask, is_causal=causal
            )
            x = x + a.o_proj(o.transpose(1, 2).reshape(B, T, self.H * self.D))
            x = x + layer.mlp(layer.post_attention_layernorm(x))
        return self.t3.speech_head(self.t3.tfmr.norm(x)).float()

    # T3.inference's sampling on the last logits (2, V) -> a token (1, 1)
    def sample(self, logits):
        cond, uncond = logits[0:1], logits[1:2]
        x = cond + self.cfgw * (cond - uncond)
        x = torch.where(self.seen, torch.where(x < 0, x * self.rep, x / self.rep), x)
        x = x / self.temp
        p = torch.softmax(x, -1)
        p = torch.softmax(x.masked_fill(p < self.minp * p.amax(-1, keepdim=True), float("-inf")), -1)
        tok = (p / self.noise).argmax(-1, keepdim=True)  # multinomial (Gumbel-max), without a sync
        self.seen.index_fill_(0, tok.view(-1), True)
        return tok

    # a graph's body: the token in self.tok, at self.pos, gives the next one in self.tok
    def step(self, kv_len):
        e = self.t3.speech_emb(self.tok) + self.sp_table.index_select(0, self.sp)[None]
        self.mask.index_fill_(-1, self.pos, 0.0)

        def write(buf, val):
            buf.index_copy_(2, self.pos, val)

        cos, sin = self.cos.index_select(0, self.pos)[None], self.sin.index_select(0, self.pos)[None]
        x = e.to(self.dtype).expand(2, 1, -1)
        self.tok.copy_(self.sample(self.layers(x, cos, sin, write, kv_len, mask=self.mask[..., :kv_len])[:, -1]))
        self.pos.add_(1)
        self.sp.add_(1)

    # bucket b's graph of step, in the graphs' shared pool (one runs at a time); never during a generation
    def capture(self, b, step):
        s = torch.cuda.Stream()
        s.wait_stream(torch.cuda.current_stream())
        with torch.cuda.stream(s), torch.inference_mode():
            for _ in range(2):  # warm up (compiled: compile) outside the capture
                self.pos.fill_(1)
                step(b)
        torch.cuda.current_stream().wait_stream(s)
        self.pos.fill_(1)
        g = torch.cuda.CUDAGraph()
        with torch.inference_mode(), torch.cuda.graph(g, pool=self.pool):
            step(b)
        self.pool = g.pool()
        torch.cuda.synchronize()
        return g

    def plain(self):
        for b in BUCKETS:
            self.graphs[b] = self.capture(b, self.step)

    # the next bucket's compiled graph (about a second with the cache filled); False once all are made
    def compile_next(self):
        self.cstep = self.cstep or torch.compile(self.step)  # kv_len is made dynamic at its second value: 2 compiles
        b = next((b for b in BUCKETS if b not in self.compiled), None)
        if b is None:
            return False
        self.compiled[b] = self.capture(b, self.cstep)
        return True

    # T3.inference's arguments and result: the speech tokens (1, n), the stop token last
    @torch.inference_mode()
    def inference(self, *, t3_cond, text_tokens, max_new_tokens=1000, temperature=0.8, cfg_weight=0.5,
                  repetition_penalty=1.2, min_p=0.05, **_):
        t3, hp = self.t3, self.t3.hp
        text_tokens = torch.atleast_2d(text_tokens).to(dtype=torch.long, device=self.dev)
        start = hp.start_speech_token * torch.ones_like(text_tokens[:, :1])
        embeds, _ = t3.prepare_input_embeds(t3_cond=t3_cond, text_tokens=text_tokens, speech_tokens=start,
                                            cfg_weight=cfg_weight)
        bos = t3.speech_emb(torch.tensor([[hp.start_speech_token]], device=self.dev)) + self.sp_table[0]
        x = torch.cat([embeds, torch.cat([bos, bos])], 1).to(self.dtype)
        P = x.shape[1]
        self.cfgw.fill_(cfg_weight)
        self.rep.fill_(float(repetition_penalty))
        self.temp.fill_(float(temperature))
        self.minp.fill_(float(min_p))
        self.seen.zero_()
        self.seen[hp.start_speech_token] = True
        self.mask.fill_(float("-inf"))
        self.mask[..., :P] = 0

        def write(buf, val):
            buf[:, :, :P] = val

        self.noise.exponential_()
        self.tok.copy_(self.sample(self.layers(x, self.cos[:P][None], self.sin[:P][None], write, P, causal=True)[:, -1]))
        self.pos.fill_(P)
        self.sp.fill_(1)
        out = [int(self.tok)]
        while out[-1] != hp.stop_speech_token and len(out) < min(max_new_tokens, BUCKETS[-1] - P):
            b = next(b for b in BUCKETS if b > P + len(out) - 1)
            self.noise.exponential_()
            self.compiled.get(b, self.graphs[b]).replay()
            out.append(int(self.tok))
        return torch.tensor(out, device=self.dev)[None]


# Run on its own (speech-expressive.py starts it): compiles a T3 of M3's shape, whose weights do not matter, into
# torch.compile's cache, then marks it filled
if __name__ == "__main__":
    from chatterbox.models.t3 import T3
    from chatterbox.models.t3.modules.t3_config import T3Config

    torch.set_num_threads(2)
    t3 = T3(T3Config.multilingual()).eval()
    t3.tfmr.to(torch.bfloat16)  # cast before it goes to the GPU: half the memory
    t3.speech_head.to(torch.bfloat16)
    g = GraphT3(t3.to("cuda"))
    while g.compile_next():
        pass
    open(filled(), "w").close()
