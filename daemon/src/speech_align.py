"""Where each sound of a recorded line is, for BMO's mouth: the line's espeak phonemes (the light voice's phonemizer)
placed on the recording by a CTC forced alignment (facebook/wav2vec2-lv-60-espeak-cv-ft, 20 ms frames; against
Piper's own timings: 17 ms off on average, 91 % of the sounds within 40 ms), the silences from the loudness. The marks
are the light voice's phonemes, [[char, start s, length s], ...], which daemon/src/visemes.ts turns into his mouth.

The expressive voice runs it on the interjection takes a machine made itself (speech-expressive.py's fill_cache):

    <the expressive voice's python> speech_align.py <BMO_EXPRESSIVE>/cache/<voice>

writes <take>.json beside each take that has none. It runs apart from the voice, on the processor, at the lowest
priority, and ends when it is done: nothing of it stays in memory, none in VRAM. scripts/mouth-marks.py uses it for
the lines heyBMO ships.

The model is fetched once, the first time a take needs it (1.3 GB, at a pinned revision), and kept at half precision
in <BMO_EXPRESSIVE>/aligner (630 MB; the marks are the same). Without it, or without the network that first time, a
take keeps the voice's rougher letter timings (speech_marks.py) and the next start tries again.

BMO_PIPER: the light voice's python (scripts/install-voice.sh), as for the daemon."""
import ast
import glob
import json
import os
import re
import shutil
import subprocess
import sys

import numpy as np

MODEL = "facebook/wav2vec2-lv-60-espeak-cv-ft"
REVISION = "ae45363bf3413b374fecd9dc8bc1df0e24c3b7f4"
HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.environ.get("BMO_EXPRESSIVE") or os.path.expanduser("~/.local/share/heybmo/expressive")
KEPT = os.path.join(HOME, "aligner")
SAID = {"Hmm...": "hmm"}  # the phonemizer reads it "hum": his mouth stays shut
STRESS = "ˈˌ"
SUBST = {"g": "ɡ", "r": "ɹ", "ɫ": "l", "ɝ": "ɜː", "ɒ": "ɑː", "e": "ɛ", "o": "oʊ", "ɬ": "l", "a": "æ"}
_model = None


# the model as it is published (its three files, at a pinned revision), in a folder that goes once it is kept at half
# precision; stopped on the way, the next try goes on from what is there
def fetch():
    os.environ["HF_HUB_OFFLINE"] = "0"  # the voice never downloads while BMO talks; this one runs apart from it
    from huggingface_hub import hf_hub_download
    from transformers import Wav2Vec2ForCTC

    part = KEPT + ".part"
    for f in ("config.json", "vocab.json", "pytorch_model.bin"):
        hf_hub_download(MODEL, f, revision=REVISION, local_dir=part)
    shutil.rmtree(KEPT, ignore_errors=True)
    Wav2Vec2ForCTC.from_pretrained(part).half().save_pretrained(KEPT)
    shutil.copy(os.path.join(part, "vocab.json"), KEPT)  # last: with it the model is whole
    shutil.rmtree(part)


def model(device):
    global _model
    if _model is None:
        if not os.path.exists(os.path.join(KEPT, "vocab.json")):
            fetch()
        import torch
        from transformers import Wav2Vec2ForCTC

        m = Wav2Vec2ForCTC.from_pretrained(KEPT, torch_dtype=torch.float32).eval().to(device)
        _model = (m, json.load(open(os.path.join(KEPT, "vocab.json"))), torch)
    return _model


def emissions(y, sr, device="cpu"):
    import librosa

    m, _, torch = model(device)
    x = librosa.resample(y.astype(np.float32), orig_sr=sr, target_sr=16000)
    x = (x - x.mean()) / (x.std() + 1e-7)
    with torch.inference_mode():
        return torch.log_softmax(m(torch.tensor(x)[None].to(device)).logits[0].float(), -1).cpu().numpy()


# Piper's characters to the model's tokens (longest first): [(token id, [indices of the chars it covers])]
def tokens(chars, vocab):
    out, i = [], 0
    while i < len(chars):
        c = chars[i]
        if c in STRESS or c == " " or not c.strip() or c in "^$_.,!?;:…—–-\"'()":
            i += 1
            continue
        for n in (3, 2, 1):
            js, s = [], ""
            k = i
            while k < len(chars) and len(js) < n:  # skip stress marks inside a diphthong
                if chars[k] not in STRESS:
                    js.append(k)
                    s += chars[k]
                elif not js:
                    break
                k += 1
            if len(js) == n and s in vocab:
                out.append((vocab[s], js))
                i = js[-1] + 1
                break
        else:
            if c == "ː" and out:
                out[-1][1].append(i)
            elif SUBST.get(c) in vocab:
                out.append((vocab[SUBST[c]], [i]))
            i += 1
    return out


def viterbi(lp, seq, blank=0):
    T, S = lp.shape[0], 2 * len(seq) + 1
    ext = np.array([blank if i % 2 == 0 else seq[i // 2] for i in range(S)])
    skippable = np.array([i % 2 == 1 and i >= 2 and ext[i] != ext[i - 2] for i in range(S)])
    neg = -1e9
    dp = np.full(S, neg)
    dp[0], dp[1] = lp[0, ext[0]], lp[0, ext[1]]
    bp = np.zeros((T, S), np.int8)
    for i in range(1, T):
        cand = np.stack([dp, np.concatenate([[neg], dp[:-1]]), np.where(skippable, np.concatenate([[neg, neg], dp[:-2]]), neg)])
        bp[i] = cand.argmax(0)
        dp = cand.max(0) + lp[i, ext]
    s = S - 1 if dp[S - 1] >= dp[S - 2] else S - 2
    path = []
    for i in range(T - 1, -1, -1):
        path.append(s)
        s -= int(bp[i, s])
    first, last = {}, {}
    for i, s in enumerate(reversed(path)):
        if s % 2:
            first.setdefault(s // 2, i)
            last[s // 2] = i
    return [first.get(k) for k in range(len(seq))], [last.get(k) for k in range(len(seq))]


# 10 ms frames that are silent (40 dB under the loudest), as runs [start s, end s] of 60 ms or more
def silences(y, sr, floor=-40.0, min_s=0.06):
    hop = int(0.01 * sr)
    n = len(y) // hop
    db = 10 * np.log10((y[: n * hop].reshape(n, hop).astype(np.float64) ** 2).mean(1) + 1e-12)
    quiet = db < db.max() + floor
    runs, a = [], None
    for i, q in enumerate(list(quiet) + [False]):
        if q and a is None:
            a = i
        elif not q and a is not None:
            if (i - a) * 0.01 >= min_s or a == 0 or i == n:
                runs.append([a * 0.01, i * 0.01])
            a = None
    return runs


# chars: the text's phonemes, one character each -> the marks
def align(y, sr, chars, device="cpu", frame=0.02):
    _, vocab, _ = model(device)
    lp = emissions(y, sr, device)
    toks = tokens(chars, vocab)
    first, _ = viterbi(lp, [t for t, _ in toks])
    total = len(y) / sr
    starts = [max(0.0, f * frame) for f in first]
    sil = silences(y, sr)
    lead = sil[0][1] if sil and sil[0][0] == 0 else 0.0
    tail = sil[-1][0] if sil and sil[-1][1] >= total - 0.011 else total
    starts[0] = max(min(starts[0], lead + 0.04), lead) if starts else 0
    marks = [["^", 0.0, round(starts[0], 3)]] if starts else []
    for k, (_, js) in enumerate(toks):
        a = starts[k]
        e = starts[k + 1] if k + 1 < len(toks) else tail
        e = max(e, a + 0.01)
        gap = None
        # a silence between this sound and the next one ends this one
        for s0, s1 in sil:
            if s0 > a and s1 <= e + 0.03 and s0 < e and s0 > 0 and s1 < total:
                gap = [s0, min(s1, e)]
                break
        end = gap[0] if gap else e
        # stress marks before this token's first char, at its start
        j0 = js[0]
        pre = []
        j = j0 - 1
        while j >= 0 and chars[j] in STRESS:
            pre.append(chars[j])
            j -= 1
        for c in pre:
            marks.append([c, round(a, 3), 0.0])
        d = (end - a) / len(js)
        for n, j in enumerate(js):
            marks.append([chars[j], round(a + n * d, 3), round(d, 3)])
        nxt = toks[k + 1][1][0] if k + 1 < len(toks) else len(chars)
        word = any(chars[j] == " " for j in range(js[-1] + 1, nxt))
        if gap:
            marks.append([" ", round(gap[0], 3), round(gap[1] - gap[0], 3)])
        elif word:
            marks.append([" ", round(end, 3), 0.0])
    if marks:
        end = marks[-1][1] + marks[-1][2]
        marks.append(["$", round(end, 3), round(max(0.0, total - end), 3)])
    return marks


# the light voice's phonemizer: the texts' phonemes
def phonemes(texts):
    python = os.environ.get("BMO_PIPER") or os.path.expanduser("~/.local/share/heybmo/piper/bin/python")
    ask = "".join(json.dumps({"type": "phonemes", "id": str(i), "text": t}) + "\n" for i, t in enumerate(texts))
    out = subprocess.run([python, os.path.join(HERE, "speech-worker.py")], input=ask, capture_output=True, text=True).stdout
    got = {m["id"]: m["phonemes"] for m in map(json.loads, out.splitlines()) if m.get("type") == "phonemes"}
    return [list(got[str(i)]) for i in range(len(texts))]


# the takes' words: speech-expressive.py's BARE (read, not imported: it loads the whole voice)
def bare():
    src = open(os.path.join(HERE, "speech-expressive.py")).read()
    return ast.literal_eval(re.search(r"^BARE = (\{.*?^\})", src, re.S | re.M).group(1))


# jobs: [(a recording, its text; "": a take, the word of its name)] -> <recording>.json beside each
def mark(jobs, device="cpu"):
    import soundfile as sf

    words = bare()
    jobs = [(f, t or words.get(os.path.basename(f).split("_")[0], [""])[0]) for f, t in jobs]
    jobs = [(f, t) for f, t in jobs if t]  # a take of a word he no longer says: left as it is
    if not jobs:
        return 0
    for (f, text), chars in zip(jobs, phonemes([t for _, t in jobs])):
        y, sr = sf.read(f, dtype="float32")
        marks = align(y.mean(1) if y.ndim > 1 else y, sr, list(SAID.get(text, chars)), device)
        with open(f[:-4] + ".json.part", "w") as o:
            json.dump({"text": text, "marks": marks}, o, ensure_ascii=False)
            o.write("\n")
        os.replace(f[:-4] + ".json.part", f[:-4] + ".json")  # the voice reads it while it talks: whole or not there
        print(f"bmo voice: {os.path.basename(f)}, {len(marks)} mouth marks", file=sys.stderr)
    return len(jobs)


# a folder's takes that have no marks yet
def unmarked(folder):
    return [f for f in sorted(glob.glob(os.path.join(folder, "*.wav"))) if not os.path.exists(f[:-4] + ".json")]


if __name__ == "__main__":
    if len(sys.argv) < 2:  # self-check, without the model: three sounds where made-up emissions hear them
        lp = np.full((10, 4), -9.0)
        lp[np.arange(10), [0, 1, 1, 0, 2, 2, 2, 0, 3, 3]] = 0.0
        assert viterbi(lp, [1, 2, 3]) == ([1, 4, 8], [2, 6, 9])
        y = np.concatenate([np.zeros(2400), np.ones(4800), np.zeros(1200), np.ones(4800), np.zeros(2400)])
        assert silences(y, 24000) == [[0.0, 0.1], [0.55, 0.65]]  # a 50 ms gap is no silence
        print("ok")
        sys.exit()
    os.nice(19)
    os.environ.setdefault("TQDM_DISABLE", "1")  # the progress bars would fill the daemon's log
    os.environ.setdefault("OMP_NUM_THREADS", "2")
    try:
        mark([(f, "") for f in unmarked(sys.argv[1])])
    except Exception as e:  # no network for the model, no light voice: the letter timings stay
        sys.exit(f"bmo voice: takes' mouth marks not made ({e})")
