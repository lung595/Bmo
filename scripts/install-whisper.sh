#!/usr/bin/env bash
# Builds whisper.cpp with Vulkan (any GPU: NVIDIA, Intel Arc, AMD) and fetches the model Bmo
# uses to turn your voice into text. Everything stays in your home folder.
# Needs once: sudo dnf install -y glslc vulkan-tools cmake gcc-c++ git
set -euo pipefail
src="$HOME/.local/src/whisper.cpp"
model="$HOME/.local/share/heybmo/models/ggml-large-v3-turbo-q5_0.bin"
vad="$HOME/.local/share/heybmo/models/ggml-silero-v5.1.2.bin"
[ -d "$src" ] || git clone --depth 1 --branch v1.8.3 https://github.com/ggml-org/whisper.cpp "$src"
cmake -S "$src" -B "$src/build" -DGGML_VULKAN=ON -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF
cmake --build "$src/build" -j"$(nproc)" --target whisper-cli
if [ ! -f "$model" ]; then
    mkdir -p "$(dirname "$model")"
    curl -fL --retry 3 -o "$model.part" https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
    mv "$model.part" "$model"
fi
# voice detection, so silence gives no invented phrase
[ -f "$vad" ] || curl -fL --retry 3 -o "$vad" https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
"$src/build/bin/whisper-cli" -m "$model" -f "$src/samples/jfk.wav" -nt 2>&1 | grep -E "ggml_vulkan: 0|total time"
