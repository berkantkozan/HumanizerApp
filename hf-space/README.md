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

# Kalem Studio — Free Neural Model Service

A lightweight FastAPI microservice built for **Hugging Face Spaces (CPU Basic — free, 2 vCPU, 16 GB RAM)**. It hosts pretrained, ungated, permissive-license (MIT / Apache-2.0) English and Turkish AI detectors alongside optional open-weight humanizer models so Kalem Studio does not exceed Render Free's 512 MB RAM limit.

## Included Open-Source Models

| Role | Language | Model | License | Runtime |
| --- | --- | --- | --- | --- |
| Primary AI Detector | EN + TR (15 langs, 2,048 ctx) | [`sloptotal/multilingual-fast-ai-detector`](https://huggingface.co/sloptotal/multilingual-fast-ai-detector) (INT8 ONNX, 294 MB) | MIT | `onnxruntime` |
| Specialist AI Detector | EN | [`desklib/ai-text-detector-v1.01`](https://huggingface.co/desklib/ai-text-detector-v1.01) (DeBERTa-v3-large) | MIT | PyTorch CPU |
| Specialist AI Detector | TR | [`ads2009/turkish-ai-text-detector-convbert-last`](https://huggingface.co/ads2009/turkish-ai-text-detector-convbert-last) (ConvBERTurk) | Apache-2.0 | PyTorch CPU |
| Open-Weight Humanizer | TR | [`ekremcet/humanizer-tr`](https://huggingface.co/ekremcet/humanizer-tr) (Qwen3-1.7B, Q4F16 ONNX, 1.52 GB) | Apache-2.0 | `onnxruntime` (lazy-loaded) |
| Open-Weight Humanizer | EN | [`mradermacher/authormist-originality-GGUF`](https://huggingface.co/mradermacher/authormist-originality-GGUF) (`Q4_K_M`, 1.84 GB; upstream `authormist/authormist-originality`) | MIT | `llama-cpp-python` (lazy-loaded) |

Peak RAM with all five models loaded stays around **~8–9 GB** (well inside the free 16 GB limit). Detectors warm up in a background thread after port `7860` opens; the two humanizer models download and load on demand only when `/humanize` is called.

## Kurulum (Türkçe — 3 Adım, Ücretsiz)

1. [huggingface.co/new-space](https://huggingface.co/new-space) adresinde yeni bir Space oluşturun:
   - **SDK:** `Docker` → `Blank`
   - **Hardware:** `CPU basic · 2 vCPU · 16 GB · FREE` (kredi kartı gerekmez)
   - **Visibility:** `Public` *(önerilen — aşağıda `SPACE_API_KEY` ekleyerek korumalı kullanabilirsiniz; `Private` seçerseniz HF proxy'si kendi özel anahtarınızı değil, Hugging Face **Read** token'ınızı `hf_...` olarak bekler)*
2. Bu klasördeki 4 dosyayı (`Dockerfile`, `requirements.txt`, `app.py`, `README.md`) Space'inizin **Files → Add file → Upload files** ekranına yükleyin (veya `README.md` dosyasının üzerine yazın). İlk Docker derlemesi yaklaşık 3–5 dakika sürer.
3. Render panelinizdeki Kalem Studio backend servisine gidip **Environment** altına şunu ekleyin:
   - `HF_SPACE_URL` = `https://<kullanici-adiniz>-<space-adiniz>.hf.space`
   - *(İsteğe bağlı güvenlik)* `Public` Space ayarlarına `SPACE_API_KEY` gizli değişkeni eklediyseniz, aynı değeri Render'da `HF_SPACE_TOKEN` olarak girin.

> Not: Hugging Face ücretsiz Space, 48 saat kullanılmazsa uykuya geçer; ilk istekte ~30–60 saniye uyanma süresi normaldir.

## Optional Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `SPACE_API_KEY` | *(empty)* | If set, `/detect` and `/humanize` require `Authorization: Bearer <SPACE_API_KEY>`. |
| `ENABLE_DESKLIB` | `1` | Set to `0` to disable `desklib/ai-text-detector-v1.01` (faster EN detection). |
| `ENABLE_TR_CONVBERT` | `1` | Set to `0` to disable `ads2009/turkish-ai-text-detector-convbert-last`. |
| `ENABLE_EN_HUMANIZER` | `1` | Set to `0` to disable `authormist-originality` GGUF humanizer. |
| `ENABLE_TR_HUMANIZER` | `1` | Set to `0` to disable `ekremcet/humanizer-tr` ONNX humanizer. |
