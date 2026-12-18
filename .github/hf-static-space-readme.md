---
title: Kalem Studio
emoji: ✒️
colorFrom: blue
colorTo: gray
sdk: static
app_file: index.html
pinned: false
license: mit
short_description: Bilingual EN/TR AI humanizer with in-browser ONNX models
---

# Kalem Studio

Open-source (MIT) bilingual **Turkish & English AI Humanizer** studio with opt-in, free **in-browser ONNX neural detectors and open-weight humanizers** (`@huggingface/transformers` + `onnxruntime-web`).

- **In-Browser Detectors (opt-in, cached once):** `sloptotal/multilingual-fast-ai-detector` (EN+TR, MIT), `onnx-community/tmr-ai-text-detector-ONNX` (EN, MIT).
- **In-Browser Humanizers (opt-in, cached once):** `21amd21/hip-humanizer-web` (EN, Apache-2.0, WebGPU/WASM), `ekremcet/humanizer-tr` (TR, Apache-2.0, WebGPU).
- **Hybrid Mode:** Connects to the Kalem Studio backend (default Render Free backend) for Style-RAG + Gemini rewriting with zero model download.

Source repository: [berkantkozan/HumanizerApp](https://github.com/berkantkozan/HumanizerApp)
