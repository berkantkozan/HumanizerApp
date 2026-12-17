---
title: Kalem Studio Models
emoji: ✒️
colorFrom: blue
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
license: mit
short_description: EN/TR AI detectors and humanizers for Kalem Studio
---

# Kalem Studio — Optional Neural Model Service (Docker)

A lightweight FastAPI microservice for **self-hosted Docker (16 GB+ RAM)**, **local Python**, or **Hugging Face Spaces with PRO** (`CPU Basic · 2 vCPU · 16 GB RAM`). It hosts pretrained, ungated, permissive-license (MIT / Apache-2.0) English and Turkish AI detectors alongside optional open-weight humanizer models so Kalem Studio does not exceed Render Free's 512 MB RAM limit.

> **Looking for a 100% free setup with no server?** Hugging Face now requires a **PRO** subscription to host Docker Spaces on `cpu-basic` (and an account at least **30 days old** for free ZeroGPU). Kalem Studio's web studio already includes **opt-in in-browser ONNX models** (`SlopTotal mmBERT`, `TMR RoBERTa`, `HIP Qwen3-0.6B`, and `Humanizer TR`) that run free inside each visitor's browser with zero server.

## Included Open-Source Models

| Role | Language | Model | License | Runtime |
| --- | --- | --- | --- | --- |
| Primary AI Detector | EN + TR (15 langs, 2,048 ctx) | [`sloptotal/multilingual-fast-ai-detector`](https://huggingface.co/sloptotal/multilingual-fast-ai-detector) (INT8 ONNX, 294 MB) | MIT | `onnxruntime` |
| Specialist AI Detector | EN | [`desklib/ai-text-detector-v1.01`](https://huggingface.co/desklib/ai-text-detector-v1.01) (DeBERTa-v3-large) | MIT | PyTorch CPU |
| Specialist AI Detector | TR | [`ads2009/turkish-ai-text-detector-convbert-last`](https://huggingface.co/ads2009/turkish-ai-text-detector-convbert-last) (ConvBERTurk) | Apache-2.0 | PyTorch CPU |
| Open-Weight Humanizer | TR | [`ekremcet/humanizer-tr`](https://huggingface.co/ekremcet/humanizer-tr) (Qwen3-1.7B, Q4F16 ONNX, 1.52 GB) | Apache-2.0 | `onnxruntime` (lazy-loaded) |
| Open-Weight Humanizer | EN | [`mradermacher/authormist-originality-GGUF`](https://huggingface.co/mradermacher/authormist-originality-GGUF) (`Q4_K_M`, 1.84 GB; upstream `authormist/authormist-originality`) | MIT | `llama-cpp-python` (lazy-loaded) |

Peak RAM with all five models loaded stays around **~8–9 GB**. Detectors warm up in a background thread after port `7860` opens; the two humanizer models download and load on demand only when `/humanize` is called.

## Kurulum (Türkçe — İsteğe Bağlı Sunucu)

1. **Yerel / Kendi Docker sunucunuz (16 GB+ RAM):**
   ```bash
   docker build -t kalem-models .
   docker run -p 7860:7860 -e SPACE_API_KEY="gizli-anahtar" kalem-models
   ```
   *(Alternatif olarak Hugging Face **PRO** hesabınız varsa `huggingface.co/new-space` üzerinde `Docker → Blank` / `CPU basic` seçip bu 4 dosyayı yükleyebilirsiniz.)*
2. **Visibility (HF PRO kullanıyorsanız):** `Public` + `SPACE_API_KEY` önerilir. `Private` seçerseniz HF proxy'si kendi özel anahtarınızı değil, Hugging Face **Read** token'ınızı (`hf_...`) bekler.
3. Render panelinizdeki Kalem Studio backend servisine gidip **Environment** altına şunu ekleyin:
   - `HF_SPACE_URL` = servis adresiniz (ör. `https://<kullanici>-<space>.hf.space` veya kendi alan adınız)
   - *(İsteğe bağlı güvenlik)* `SPACE_API_KEY` tanımladıysanız, aynı değeri Render'da `HF_SPACE_TOKEN` olarak girin.

> Not: Hugging Face Space 48 saat kullanılmazsa uykuya geçer; ilk istekte ~30–60 saniye uyanma süresi normaldir.

## Optional Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `SPACE_API_KEY` | *(empty)* | If set, `/detect` and `/humanize` require `Authorization: Bearer <SPACE_API_KEY>`. |
| `ENABLE_DESKLIB` | `1` | Set to `0` to disable `desklib/ai-text-detector-v1.01` (faster EN detection). |
| `ENABLE_TR_CONVBERT` | `1` | Set to `0` to disable `ads2009/turkish-ai-text-detector-convbert-last`. |
| `ENABLE_EN_HUMANIZER` | `1` | Set to `0` to disable `authormist-originality` GGUF humanizer. |
| `ENABLE_TR_HUMANIZER` | `1` | Set to `0` to disable `ekremcet/humanizer-tr` ONNX humanizer. |
