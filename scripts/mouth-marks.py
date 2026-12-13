"""The mouth marks of BMO's recorded lines: for each shipped clip (assets/voice/hey.wav, rizz.wav) and each kept
interjection take (assets/voice/expressive/hybrid-fish/*.wav), <name>.json beside it with its phonemes timed on the
recording itself: {"text": ..., "marks": [[char, start s, length s], ...]} (speech.ts reads a clip's,
speech-expressive.py a take's). The alignment is daemon/src/speech_align.py's, which also says where its model is
kept. Run again when a clip or a take changes:

    <a python with torch, transformers, librosa, soundfile> scripts/mouth-marks.py [cpu|cuda]

The takes a machine makes itself get theirs from the expressive voice (speech-expressive.py)."""
import glob
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
VOICE = os.path.join(HERE, "../assets/voice")
sys.path.insert(0, os.path.join(HERE, "../daemon/src"))
from speech_align import mark  # noqa: E402

# speech.ts's CLIPS, as he says them ("BMO" would be spelled out)
CLIPS = {"hey.wav": "Hey!", "rizz.wav": "Feeling needy, huh?", "warm.wav": "Beemo is so warm!"}

if __name__ == "__main__":
    jobs = [(os.path.join(VOICE, f), t) for f, t in CLIPS.items()]
    jobs += [(f, "") for f in sorted(glob.glob(os.path.join(VOICE, "expressive/*/*.wav")))]
    mark(jobs, sys.argv[1] if len(sys.argv) > 1 else "cpu")
