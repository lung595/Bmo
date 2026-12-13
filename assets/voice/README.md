# BMO's voice

`bmo.onnx` and `bmo.onnx.json` are the **Custom BMO Voice Model (v1.0)** by brenpoly, from the release
[`v1.0-voice`](https://github.com/brenpoly/be-more-agent/releases/tag/v1.0-voice) of
[brenpoly/be-more-agent](https://github.com/brenpoly/be-more-agent), copied here unchanged.

- **What it is:** a [Piper](https://github.com/OHF-Voice/piper1-gpl) text-to-speech voice, fine-tuned by
  brenpoly on top of Piper's `en_US-amy-medium`. English only. heyBMO runs it with Piper
  (`scripts/install-voice.sh`) in a separate process, on the CPU.
- **Licence:** the be-more-agent project is released under the MIT License, Copyright (c) 2026 brenpoly:

  > Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
  > documentation files (the "Software"), to deal in the Software without restriction, including without
  > limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
  > Software, and to permit persons to whom the Software is furnished to do so, subject to the following
  > conditions: The above copyright notice and this permission notice shall be included in all copies or
  > substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.

- **Piper** and its base voices come from the Rhasspy / Open Home Foundation projects (`en_US-amy-medium`: see
  its model card). Piper itself (`piper-tts`, GPL-3.0) is not in this repo: the install script fetches it.

## hey.wav

BMO's "Hey!" for the hey gag: a recorded "hey" whose rights lung595 acquired, made to sound like it comes out of a
small game console (8 bit at 11 kHz, then a small speaker: 450 to 4500 Hz, +5 dB at 2.3 kHz, light drive), same
intonation and grain. It is not under the MIT license: it is used here under that license only.

## rizz.wav

BMO's "Feeling needy, huh?" for the rizz gag, played with his bubble whichever voice engine is set, so the line is
always the same take and needs no GPU. A take of the expressive voice's default (M3, Chatterbox multilingual v3,
cloning the Fish Audio BMO voice's sample: ARCHITECTURE.md), teasing: exaggeration 0.75, cfg 0.35. Only its
silences are trimmed (30 ms kept before the voice, 150 ms after); 1.34 s, 24 kHz.

## songs/

BMO's Christmas songs, sung in his voice: `we-wish-you.flac` ("We Wish You a Merry Christmas", 21 s) and
`jingle-bells.flac` ("Jingle Bells", verse and chorus, 56 s), with their notes and pages (`<id>.json`).

- **The songs:** both are in the public domain ("We Wish You a Merry Christmas", English traditional;
  "Jingle Bells", James Lord Pierpont, 1857). Their melody and words were written down for heyBMO from the public
  domain tunes, in C major for his range; no recording, arrangement or score of anyone else's was used.
- **The voice:** made once in the voice lab. The expressive voice's default (M3, Chatterbox multilingual v3, MIT,
  cloning the Fish Audio BMO voice's sample, as for rizz.wav) says each line; Praat's PSOLA (parselmouth, GPL-3.0,
  used as a tool) sets each syllable on its note and in time; that take is the voice prompt of
  [SoulX-Singer](https://github.com/Soul-AILab/SoulX-Singer) (Apache-2.0 code and weights), which sings the whole
  song from the score. No fish-speech output is in them. Loudness matched to rizz.wav; 24 kHz, 16-bit FLAC.

## Fan project disclaimer

heyBMO and this voice are a non-commercial fan project. "BMO" and Adventure Time are trademarks and copyrights of
Cartoon Network and Warner Bros. Discovery. This project is not affiliated with, endorsed by, or sponsored by
Cartoon Network or its parent companies. The voice imitates the character; it is meant for personal,
non-commercial use.
