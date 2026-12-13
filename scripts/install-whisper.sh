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
# each file checked against the sha256 the daemon's installer pins (daemon/src/install/catalog.ts)
fetch() {
    [ -f "$1" ] && return
    mkdir -p "$(dirname "$1")"
    curl -fL --retry 3 -o "$1.part" "$2"
    echo "$3  $1.part" | sha256sum -c - || exit 1
    mv "$1.part" "$1"
}
fetch "$model" https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin 394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2
# voice detection, so silence gives no invented phrase
fetch "$vad" https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin 29940d98d42b91fbd05ce489f3ecf7c72f0a42f027e4875919a28fb4c04ea2cf
"$src/build/bin/whisper-cli" -m "$model" -f "$src/samples/jfk.wav" -nt 2>&1 | grep -E "ggml_vulkan: 0|total time"
