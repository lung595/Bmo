"""The dictation benchmark's fixed recordings, made once (scripts/perf/dictation.ts runs it with the expressive voice's
venv): each French sentence said by Chatterbox multilingual in French, cloning the expressive voice's sample, at 16 kHz.
argv: the output folder, then the sentences."""

import os
import sys

import numpy as np
import soundfile as sf
import torch
from scipy.signal import resample_poly

HOME = os.environ.get("BMO_EXPRESSIVE") or os.path.expanduser("~/.local/share/heybmo/expressive")
os.environ.setdefault("HF_HOME", os.path.join(HOME, "hf"))
os.environ.setdefault("HF_HUB_OFFLINE", "1")
DEVICE = "xpu" if torch.xpu.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
if DEVICE != "cuda":  # the checkpoints were saved from CUDA
    load = torch.load
    torch.load = lambda *a, **kw: load(*a, **{**kw, "map_location": kw.get("map_location") or "cpu"})

from chatterbox.mtl_tts import ChatterboxMultilingualTTS  # noqa: E402

out, texts = sys.argv[1], sys.argv[2:]
os.makedirs(out, exist_ok=True)
torch.manual_seed(7)
tts = ChatterboxMultilingualTTS.from_pretrained(device=DEVICE, t3_model="v3")
tts.prepare_conditionals(os.path.join(HOME, "fish/fish.wav"), exaggeration=0.5)
for i, t in enumerate(texts):
    y = tts.generate(t, language_id="fr", exaggeration=0.5, cfg_weight=0.5, temperature=0.6).squeeze(0).numpy()
    y = resample_poly(y, 2, 3).astype(np.float32)  # 24 kHz to 16 kHz
    y = np.concatenate([np.zeros(4000, np.float32), y * (0.8 / max(1e-6, float(np.abs(y).max()))), np.zeros(8000, np.float32)])
    sf.write(os.path.join(out, f"{i}.wav"), y, 16000, subtype="PCM_16")
