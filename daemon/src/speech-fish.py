"""fish-speech 1.5 for the expressive voice (speech-expressive.py starts it, in fish-speech's own venv): zero-shot,
cloning a reference voice from a few seconds of it and their transcript. Its weights are CC-BY-NC-SA-4.0.

argv: the fish folder (venv/, checkpoint/, <ref>.wav, <ref>.txt), the reference's name (fish or bmo)
stdin, JSON lines:  {"text": "..."}
stdout, JSON lines: {"sr": 44100} once loaded, then {"pcm": "<base64 s16le mono>"} per input line
"""

import base64
import ctypes
import json
import os
import sys

ctypes.CDLL(None).prctl(15, b"bmo-voice", 0, 0, 0)  # PR_SET_NAME, first: the process list shows BMO Voice
PROTO = sys.stdout  # the protocol's channel: anything a library prints goes to stderr
sys.stdout = sys.stderr
os.environ.setdefault("TQDM_DISABLE", "1")

import librosa  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402
from loguru import logger  # noqa: E402
from fish_speech.models.text2semantic.inference import generate_long, load_model  # noqa: E402
from fish_speech.models.vqgan.inference import load_model as load_vq  # noqa: E402

logger.remove()  # fish-speech logs five lines per sentence: only its warnings reach the daemon's log
logger.add(sys.stderr, level="WARNING")
D, REF = sys.argv[1], sys.argv[2]
CK = os.path.join(D, "checkpoint")
DEV = "xpu" if os.environ.get("BMO_VOICE_DEVICE") == "xpu" else "cuda"  # the expressive worker's GPU (ROCm's is "cuda")
model, decode_one_token = load_model(CK, DEV, torch.bfloat16)
with torch.device(DEV):
    model.setup_caches(max_batch_size=1, max_seq_len=model.config.max_seq_len, dtype=next(model.parameters()).dtype)
vq = load_vq("firefly_gan_vq", os.path.join(CK, "firefly-gan-vq-fsq-8x1024-21hz-generator.pth"), device=DEV)
SR = vq.spec_transform.sample_rate
REF_TEXT = open(os.path.join(D, REF + ".txt")).read().strip()
with torch.inference_mode():
    a = torch.from_numpy(librosa.load(os.path.join(D, REF + ".wav"), sr=SR, mono=True)[0]).to(DEV)[None, None]
    PROMPT = vq.encode(a, torch.tensor([a.shape[2]], device=DEV))[0][0]


def say(text):
    outs = []
    with torch.inference_mode():
        for r in generate_long(model=model, device=DEV, decode_one_token=decode_one_token, text=text,
                               max_new_tokens=int(21.5 * (2.0 + 0.15 * len(text))),  # a run-on stops in time
                               top_p=0.7, repetition_penalty=1.2, temperature=0.7,
                               prompt_text=REF_TEXT, prompt_tokens=PROMPT, chunk_length=150):
            if r.action == "sample":
                y, _ = vq.decode(indices=r.codes[None], feature_lengths=torch.tensor([r.codes.shape[1]], device=DEV))
                outs.append(y[0, 0].float().cpu().numpy())
    return np.concatenate(outs) if outs else np.zeros(SR // 10, np.float32)


def emit(obj):
    PROTO.write(json.dumps(obj) + "\n")
    PROTO.flush()


say("Hello there, friend.")  # the first call is slower: paid before ready
emit({"sr": SR})
for line in sys.stdin:
    y = say(json.loads(line)["text"])
    pcm = (np.clip(y / max(1e-6, float(np.abs(y).max())) * 0.9, -1, 1) * 32767).astype("<i2").tobytes()
    emit({"pcm": base64.b64encode(pcm).decode()})
