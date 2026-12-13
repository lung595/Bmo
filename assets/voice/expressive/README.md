# The expressive voice's shipped files

The default expressive voice (the Fish voice hybrid, `hybrid-fish`) says his sentences with Chatterbox M3 cloning
`fish.wav`, and replays his interjections from takes fish-speech 1.5 made once: `hybrid-fish/<word>_<n>.wav`, six
kept per word (one for "Psst"). They ship here so installing the voice never downloads or runs fish-speech. The
installer (Settings › System › Dependencies › Expressive voice) copies them into
`~/.local/share/heybmo/expressive` (`cache/hybrid-fish/` and `fish/`).

**License:** CC-BY-NC-SA-4.0, not MIT: see [LICENSE](LICENSE) for the attribution and the full text. This folder is
the one exception to heyBMO's MIT license.
