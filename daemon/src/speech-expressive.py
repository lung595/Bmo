"""BMO's expressive voice: Chatterbox (its exaggeration set by the reply's mood) with safeguards, behind the same
protocol as speech-worker.py, so speech.ts runs either one (Settings › Voice engine). speech.ts starts it on a CUDA
GPU on AC power, and kills it after 10 minutes without a word, which frees its VRAM (about 3.5 GB, 4.5 with RVC).

stdin, JSON lines:  {"type": "say", "id": "u3", "text": "...", "mood": "excited"}  |  {"type": "cancel"}
stdout, JSON lines: {"type": "ready", "sr": 24000}
                    {"type": "chunk", "id": "u3", "pcm": "<base64 s16le mono>", "phonemes": [["t", 0.1, 0.04], ...],
                     "marks": "letters", "engine": "expressive", "tries": 1}
                    {"type": "done", "id": "u3"}
It is ready at once: until Chatterbox has loaded (about 15 s), and for a sentence that still fails its check after
the retries, the light voice says it (speech-worker.py, Piper, a child process; its chunks keep Piper's phonemes).
Each sentence: interjections respelled (normtext), one under four words joined to the next, generated, checked
(a wav2vec2 CTC transcript against the text, and the voice lab's acoustic checks), generated again while it fails
(RETRIES, within BUDGET_S), its letters timed by the same CTC pass for the mouth (marks: letters), then turned
back to bmo.onnx's timbre by RVC (speech-rvc.py, a child process in RVC's own venv) when it is installed.
Files: BMO_EXPRESSIVE (default ~/.local/share/heybmo/expressive): venv/ (this python), hf/ (HF_HOME: Chatterbox,
wav2vec2), ref.wav (the voice prompt, bmo.onnx's own voice), rvc/ (optional: venv/, applio/, bmo.pth, bmo.index).
"""

import base64
import json
import os
import queue
import re
import subprocess
import sys
import threading
import time
from math import gcd

PROTO = sys.stdout  # the protocol's channel: anything a library prints goes to stderr
sys.stdout = sys.stderr

import numpy as np  # noqa: E402
from scipy.signal import resample_poly  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.environ.get("BMO_EXPRESSIVE") or os.path.expanduser("~/.local/share/heybmo/expressive")
os.environ.setdefault("HF_HOME", os.path.join(HOME, "hf"))
os.environ.setdefault("HF_HUB_OFFLINE", "1")  # the weights are installed: never download while BMO talks
os.environ.setdefault("TQDM_DISABLE", "1")  # Chatterbox's progress bars would fill the daemon's log
RVC = os.path.join(HOME, "rvc")
USE_RVC = os.environ.get("BMO_VOICE_RVC", "1") != "0" and os.path.exists(os.path.join(RVC, "bmo.pth"))
SR = 24000  # Chatterbox's rate; RVC's and Piper's sound is resampled to it
# Per mood (the <say mood="..."> the model writes): exaggeration and cfg weight, the voice lab's C4. Lower
# exaggeration with a higher cfg is calmer, and it invents fewer words
MOODS = {
    "excited": (1.0, 0.3),
    "happy": (0.85, 0.3),
    "proud": (0.9, 0.3),
    "question": (0.7, 0.4),
    "neutral": (0.6, 0.4),
    "sad": (0.5, 0.5),
    "sleepy": (0.4, 0.5),
}
RETRIES = int(os.environ.get("BMO_VOICE_RETRIES", "2"))
# a sentence is not generated again once this much time went into it: the light voice says it instead
BUDGET_S = float(os.environ.get("BMO_VOICE_BUDGET_S", "3"))
MAX_CER = 0.35
ACOUSTIC = ("burst", "f0jump", "dur", "gap")


def emit(obj):
    with lock:
        PROTO.write(json.dumps(obj, ensure_ascii=False) + "\n")
        PROTO.flush()


def resample(y, sr_from, sr_to):
    if sr_from == sr_to:
        return y
    g = gcd(sr_from, sr_to)
    return resample_poly(y, sr_to // g, sr_from // g).astype(np.float32)


def s16(y):
    return (np.clip(y, -1, 1) * 32767).astype("<i2").tobytes()


# ── Text ──

# Interjections spelled the way Chatterbox says them reliably (the voice lab's normtext)
SPELLING = [
    (r"\bTa-?da+h?\b", "Tah-dah"),
    (r"\bUh-oh\b", "Uh oh"),
    (r"\bHm+\b(\.\.\.|…)?", "Hmmm..."),
    (r"\bWhoa+\b", "Whoaa"),
    (r"\bYay\b", "Yaay"),
    (r"\bPss+t\b", "Psst"),
]


def normtext(text):
    for pat, rep in SPELLING:
        text = re.sub(pat, rep, text, flags=re.I)
    return text


# The text's sentences, one under four words joined to the next ("Ta-da!" alone is where Chatterbox glitches most)
def pieces(text):
    out = []
    for s in re.split(r"(?<=[.!?…])\s+", text.strip()):
        if out and len(out[-1].split()) < 4:
            out[-1] += " " + s
        elif s:
            out.append(s)
    return out


def letters(text):
    t = re.sub(r"[^A-Z' ]", " ", text.upper().replace("BMO", "BEEMO"))
    return " ".join(t.split())


def syllables(text):
    n = 0
    for w in re.findall(r"[A-Za-z']+", text.lower()):
        if w in ("bmo", "beemo"):
            n += 2
        elif w in ("psst", "shh", "hmm", "hmmm", "hm"):
            n += 1
        else:
            g = re.findall(r"[aeiouy]+", w)
            n += max(1, len(g) - (1 if w.endswith("e") and len(g) > 1 and not w.endswith(("le", "ee")) else 0))
    return n


def _lev(a, b):
    d = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, cb in enumerate(b, 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (ca != cb))
    return d[-1]


def _runs(b):
    out, c = [], 0
    for x in list(b) + [False]:
        if x:
            c += 1
        elif c:
            out.append(c)
            c = 0
    return out


# The voice lab's acoustic checks (glitch.py), on 10 ms frames: burst (loud, noise-flat frames where a vowel should
# be: the "krr" on Ta-da), f0jump (squeaks), dur (far longer or shorter than the text needs), gap (a long silence
# inside: babble after the line seemed over)
def acoustic(y, sr, text):
    import librosa
    import parselmouth

    y = y / max(1e-6, float(np.abs(y).max()))
    hop, win = int(0.01 * sr), int(0.025 * sr)
    db = 20 * np.log10(librosa.feature.rms(y=y, frame_length=win, hop_length=hop)[0] + 1e-9)
    idx = np.flatnonzero(db > db.max() - 35)
    span = (idx[-1] - idx[0] + 1) * 0.01 if len(idx) else 0.0
    gaps = float((np.diff(idx) * 0.01).max()) if len(idx) > 1 else 0.0
    expect = 0.2 * syllables(text) + 0.25 * len(re.findall(r"[.!?,;:]+\s+\S|\.\.\.", text)) + 0.1
    S = np.abs(librosa.stft(y, n_fft=1024, hop_length=hop, win_length=win)) + 1e-10
    flat = np.exp(np.mean(np.log(S), 0)) / np.mean(S, 0)
    n = min(len(flat), len(db))
    f0 = parselmouth.Sound(y.astype(np.float64), sr).to_pitch_ac(time_step=0.01, pitch_floor=75, pitch_ceiling=900)
    f0 = f0.selected_array["frequency"]
    both = (f0[1:] > 0) & (f0[:-1] > 0)
    st = np.abs(12 * np.log2(f0[1:][both] / f0[:-1][both]))
    return {
        "burst": any(r >= 3 for r in _runs((db[:n] > db.max() - 12) & (flat[:n] > 0.30))),
        "f0jump": int(np.sum(st > 7)) >= 2,
        "dur": span > 2.3 * expect + 0.7 or span < 0.35 * expect,
        "gap": gaps > 0.9,
    }


# ── The light voice, for what the expressive one cannot say ──


class Light:
    def __init__(self):
        python = os.environ.get("BMO_PIPER") or os.path.expanduser("~/.local/share/heybmo/piper/bin/python")
        self.p = subprocess.Popen(
            [python, os.path.join(HERE, "speech-worker.py")], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True
        )
        self.sr = json.loads(self.p.stdout.readline())["sr"]
        self.n = 0

    # -> [(float32 sound at SR, Piper's phonemes)], one per sentence
    def say(self, text):
        self.n += 1
        jid = f"l{self.n}"
        self.p.stdin.write(json.dumps({"type": "say", "id": jid, "text": text}) + "\n")
        self.p.stdin.flush()
        out = []
        for line in self.p.stdout:
            m = json.loads(line)
            if m.get("id") != jid:
                continue
            if m["type"] == "done":
                break
            y = np.frombuffer(base64.b64decode(m["pcm"]), "<i2").astype(np.float32) / 32768
            out.append((resample(y, self.sr, SR), m["phonemes"]))
        return out


# ── RVC, back to bmo.onnx's timbre ──


class Rvc:
    def __init__(self):
        self.p = subprocess.Popen(
            [os.path.join(RVC, "venv/bin/python"), os.path.join(HERE, "speech-rvc.py"), RVC],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
        )
        self.sr = json.loads(self.p.stdout.readline())["sr"]

    def convert(self, y, sr):
        self.p.stdin.write(json.dumps({"pcm": base64.b64encode(s16(y)).decode(), "sr": sr}) + "\n")
        self.p.stdin.flush()
        m = json.loads(self.p.stdout.readline())
        return resample(np.frombuffer(base64.b64decode(m["pcm"]), "<i2").astype(np.float32) / 32768, m["sr"], SR)


# ── Chatterbox, checked ──


class Expressive:
    def __init__(self):
        import torch
        from chatterbox.tts import ChatterboxTTS
        from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor

        self.torch = torch
        self.tts = ChatterboxTTS.from_pretrained(device="cuda")
        self.tts.prepare_conditionals(os.path.join(HOME, "ref.wav"), exaggeration=1.0)
        self.proc = Wav2Vec2Processor.from_pretrained("facebook/wav2vec2-base-960h")
        self.ctc = Wav2Vec2ForCTC.from_pretrained("facebook/wav2vec2-base-960h").to("cuda").eval()
        self.vocab = self.proc.tokenizer.get_vocab()
        self.rvc = None
        if USE_RVC:
            try:
                self.rvc = Rvc()
            except Exception as e:  # no RVC: Chatterbox's own timbre
                print(f"bmo voice: no RVC ({e})", file=sys.stderr)
        self.say("Hi there, friend.", "neutral")  # the first generation is slower: paid before it is used

    def emissions(self, y):
        import librosa

        x = librosa.resample(y, orig_sr=self.tts.sr, target_sr=16000)
        inp = self.proc(x, sampling_rate=16000, return_tensors="pt").input_values.to("cuda")
        with self.torch.inference_mode():
            return self.torch.log_softmax(self.ctc(inp).logits[0].float(), -1).cpu().numpy()  # 20 ms frames

    # the take says the text (a CTC transcript close to it) and has no acoustic glitch
    def passes(self, y, text, lp):
        hyp = self.proc.decode(lp.argmax(-1))
        if len(text.split()) <= 2:  # an interjection alone: CTC cannot spell it, so only no extra words
            ok = len(hyp.split()) <= 2
        else:
            ref = letters(text).replace(" ", "")
            ok = _lev(ref, re.sub(r"[^A-Z']", "", hyp.upper())) / max(1, len(ref)) <= MAX_CER
        flags = acoustic(y, self.tts.sr, text)
        return ok and not any(flags[k] for k in ACOUSTIC)

    # letter timings by CTC forced alignment (Viterbi over the same emissions): [[letter, start, dur], ...]. CTC
    # marks a letter on one frame or two, so each one lasts until the next starts, like Piper's phonemes
    def align(self, text, lp):
        t = letters(text)
        seq = [self.vocab["|"] if c == " " else self.vocab.get(c, self.vocab["<unk>"]) for c in t]
        blank = self.vocab["<pad>"]
        T, S = lp.shape[0], 2 * len(seq) + 1
        if not seq or T < len(seq):
            return []
        ext = np.array([blank if i % 2 == 0 else seq[i // 2] for i in range(S)])
        skippable = np.array([i % 2 == 1 and i >= 2 and ext[i] != ext[i - 2] for i in range(S)])
        neg = -1e9
        dp = np.full(S, neg)
        dp[0] = lp[0, ext[0]]
        if S > 1:
            dp[1] = lp[0, ext[1]]
        bp = np.zeros((T, S), np.int8)
        for i in range(1, T):
            step = np.concatenate([[neg], dp[:-1]])
            skip = np.where(skippable, np.concatenate([[neg, neg], dp[:-2]]), neg)
            cand = np.stack([dp, step, skip])
            bp[i] = cand.argmax(0)
            dp = cand.max(0) + lp[i, ext]
        s = S - 1 if S == 1 or dp[S - 1] >= dp[S - 2] else S - 2
        path = []
        for i in range(T - 1, -1, -1):
            path.append(s)
            s -= int(bp[i, s])
        out = []
        for i, s in enumerate(reversed(path)):
            if s % 2:
                if out and out[-1][0] == s // 2:
                    out[-1][2] = i
                else:
                    out.append([s // 2, i, i])
        ends = [a for _, a, _ in out[1:]] + [out[-1][2] + 1] if out else []
        return [[t[k].lower(), round(a * 0.02, 3), round((e - a) * 0.02, 3)] for (k, a, _), e in zip(out, ends)]

    # -> (float32 sound at SR, letter timings, tries), or (None, None, tries) when no take passed in time
    def say(self, text, mood):
        ex, cfg = MOODS.get(mood, MOODS["neutral"])
        t0 = time.perf_counter()
        tries = 0
        while True:
            tries += 1
            t1 = time.perf_counter()
            y = self.tts.generate(text, exaggeration=ex, cfg_weight=cfg, temperature=0.8).squeeze(0).numpy()
            lp = self.emissions(y)
            if self.passes(y, text, lp):
                break
            took = time.perf_counter() - t1
            if tries > RETRIES or time.perf_counter() - t0 + took > BUDGET_S:
                return None, None, tries
        marks = self.align(text, lp)
        if self.rvc:
            try:
                y = self.rvc.convert(y, self.tts.sr)
            except Exception as e:
                print(f"bmo voice: RVC stopped ({e})", file=sys.stderr)
                self.rvc = None
        y = resample(y, self.tts.sr, SR)
        return y * (0.8 / max(1e-6, float(np.abs(y).max()))), marks, tries


lock = threading.Lock()
jobs = queue.Queue()
generation = 0  # a cancel bumps it: a job from an older generation stops
engine = None


def reader():
    global generation
    for line in sys.stdin:
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        if msg.get("type") == "cancel":
            generation += 1
            while not jobs.empty():
                jobs.get_nowait()
        elif msg.get("type") == "say":
            jobs.put({**msg, "gen": generation})
    jobs.put(None)  # stdin closed: finish what waits, then quit


def load():
    global engine
    try:
        engine = Expressive()
        print("bmo voice: expressive voice ready", file=sys.stderr)
    except Exception as e:  # no GPU, no weights, out of memory: the light voice goes on saying everything
        print(f"bmo voice: expressive voice failed to load ({e})", file=sys.stderr)


def main():
    light = Light()
    threading.Thread(target=reader, daemon=True).start()
    threading.Thread(target=load, daemon=True).start()
    emit({"type": "ready", "sr": SR})
    while True:
        job = jobs.get()
        if job is None:
            break
        for text in pieces(job["text"]):
            if job["gen"] != generation:
                break
            y, marks, tries = engine.say(normtext(text), job.get("mood")) if engine else (None, None, 0)
            if job["gen"] != generation:
                break
            if y is None:
                for pcm, ph in light.say(text):
                    emit({"type": "chunk", "id": job["id"], "pcm": base64.b64encode(s16(pcm)).decode(),
                          "phonemes": ph, "engine": "light", "tries": tries})
            else:
                emit({"type": "chunk", "id": job["id"], "pcm": base64.b64encode(s16(y)).decode(),
                      "phonemes": marks, "marks": "letters", "engine": "expressive", "tries": tries})
        emit({"type": "done", "id": job["id"]})


if __name__ == "__main__":
    main()
