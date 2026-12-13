"""RVC for the expressive voice (speech-expressive.py starts it): a sound turned to bmo.onnx's timbre with the
bmo-light model (Applio, index rate 0.3): Chatterbox's (pitch -2 semitones, since Chatterbox's BMO sits higher than
bmo.onnx) or fish-speech's interjection takes. It runs in RVC's own venv, whose numpy and transformers differ from
Chatterbox's.

argv: the rvc folder (venv/, applio/, bmo.pth, bmo.index), the pitch shift in semitones (default -2)
stdin, JSON lines:  {"pcm": "<base64 s16le mono>", "sr": 24000}
stdout, JSON lines: {"sr": 32000} once loaded, then {"pcm": "<base64 s16le mono>", "sr": 32000} per input line
"""

import base64
import ctypes
import json
import os
import sys

ctypes.CDLL(None).prctl(15, b"bmo-voice", 0, 0, 0)  # PR_SET_NAME, first: the process list shows BMO Voice
PROTO = sys.stdout  # Applio prints: everything but the protocol goes to stderr
sys.stdout = sys.stderr
D = os.path.abspath(sys.argv[1])
os.chdir(os.path.join(D, "applio"))  # Applio finds its embedder and rmvpe under ./rvc/models
sys.path.insert(0, os.getcwd())

import librosa  # noqa: E402
import numpy as np  # noqa: E402
from rvc.infer.infer import VoiceConverter  # noqa: E402

vc = VoiceConverter()
vc.get_vc(os.path.join(D, "bmo.pth"), 0)
vc.load_hubert("contentvec")
INDEX = os.path.join(D, "bmo.index")
PITCH = int(sys.argv[2]) if len(sys.argv) > 2 else -2


def convert(y16):
    o = vc.vc.pipeline(model=vc.hubert_model, net_g=vc.net_g, sid=0, audio=y16, pitch=PITCH, f0_method="rmvpe",
                       file_index=INDEX, index_rate=0.3, pitch_guidance=vc.use_f0, volume_envelope=1.0,
                       version=vc.version, protect=0.33, f0_autotune=False, f0_autotune_strength=1.0,
                       proposed_pitch=False, proposed_pitch_threshold=155.0)
    return o.astype(np.float32) / 32768 if o.dtype == np.int16 else o.astype(np.float32)


def emit(obj):
    PROTO.write(json.dumps(obj) + "\n")
    PROTO.flush()


convert(np.random.randn(16000).astype(np.float32) * 1e-4)  # the first call is slower: paid before ready
emit({"sr": vc.tgt_sr})
for line in sys.stdin:
    m = json.loads(line)
    y = np.frombuffer(base64.b64decode(m["pcm"]), "<i2").astype(np.float32) / 32768
    o = convert(librosa.resample(y, orig_sr=m["sr"], target_sr=16000))
    pcm = (np.clip(o, -1, 1) * 32767).astype("<i2").tobytes()
    emit({"pcm": base64.b64encode(pcm).decode(), "sr": vc.tgt_sr})
