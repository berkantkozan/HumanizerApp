# Kalem Studio

Open-source (MIT) bilingual **Turkish & English AI Humanizer** web studio and Chrome/Edge Manifest V3 browser extension. Built to analyze LLM writing signatures—especially Turkish academic AI patterns such as repetitive `-maktadır/-mektedir` chains, formulaic connectors (*"Sonuç olarak"*, *"Bununla birlikte"*), and English-calqued passives—and reconstruct drafts into natural, human-authored prose.

## Features

- **Turkish Academic & Multilingual Reconstruction**: Two-pass forensic stylometry + Gemini Interactions API (`gemini-4-hydrogen`) pipeline with automatic `<10%` synthetic-signal verification.
- **PDF & Word Document Workflow**: Import `.pdf`, `.docx`, `.txt`, and `.md` documents; inspect inline diffs and AI pattern audits; export formatted `.docx`, UTF-8 Turkish-safe `.pdf`, and `.txt` files.
- **Google Drive Cloud Export**: Connect Google Drive via OAuth (`drive.file`) to import documents or save humanized exports directly to Drive.
- **Bilingual UI & Light/Dark Editorial Theme**: Instant `TR` / `EN` interface switch and calibrated light/dark modes.
- **Browser Extension Boilerplate**: Includes a ready-to-load Manifest V3 Chrome/Edge extension in `/extension` and downloadable directly from the web app.

## Local Development

```bash
npm install
npm run dev
```

Set `GEMINI_API_KEY` in your environment before running.

## GitHub Pages (`gh-pages`) Deployment

This repository includes both a one-command `gh-pages` script and an automated GitHub Actions workflow (`.github/workflows/deploy-gh-pages.yml`).

- **Automated (recommended)**: Push to `main`, then in GitHub **Settings → Pages** set the source branch to `gh-pages`.
- **Manual CLI**:
  ```bash
  npm run deploy
  ```
- **Connecting the AI & Document Backend**: GitHub Pages serves the static frontend (`dist/`). Set `VITE_API_BASE_URL` in GitHub Repository Variables (or enter your deployed Express/Cloud Run backend URL inside the app's **Open Source** tab) so AI humanization and `.pdf`/`.docx` conversions route to your backend server.

## Free Backend Deployment on Render (No Credit Card Required)

This repository includes a `render.yaml` Blueprint pre-configured for Render's **Free** tier:

1. Create a free-tier Gemini API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. In Render, click **New → Blueprint** (or **New → Web Service**), connect your GitHub repository, and select the **Free** plan.
   - If configuring manually (requires **Node >= 22.18**):
     - **Build Command**: `npm install --legacy-peer-deps --no-audit --no-fund && npm run build`
     - **Start Command**: `NODE_ENV=production node server.ts`
     - **Health Check Path**: `/api/health`
3. Add environment variable `GEMINI_API_KEY` with your free-tier key.
4. Once deployed, copy your `https://<your-app>.onrender.com` URL and either set `VITE_API_BASE_URL` in GitHub Repository Variables (for `gh-pages` and Hugging Face Static Space) or paste it into the app's **Open Source** tab.

## Free Hugging Face Static Space Auto-Sync

To keep a free **Hugging Face Static Space** (such as `berkantkozan/kalem-studio`) updated automatically on every push to `main` via `.github/workflows/deploy-hf-static.yml`:

1. Create a **Write** access token on Hugging Face and add it to GitHub **Settings → Secrets and variables → Actions → Secrets** as `HF_TOKEN`.
2. In **Variables**, set `HF_STATIC_SPACE_REPO` to `<username>/<space-name>` (e.g., `berkantkozan/kalem-studio`).

The workflow verifies the target Space uses `sdk: static` before uploading `dist/` via `huggingface_hub` (with automatic LFS/Xet support for the WASM binary) and preserves `.gitattributes`.

## Free In-Browser Neural Detectors & Open-Weight Humanizers (WebGPU / WASM)

Kalem Studio integrates four ungated MIT / Apache-2.0 ONNX models directly inside a lazy Web Worker (`@huggingface/transformers` + `onnxruntime-web`). They are **strictly opt-in** (never downloaded on page load), cached once per visitor in the browser Cache API, and run free with zero server or quota on both GitHub Pages and free **Hugging Face Static Spaces**:

- **Detectors:** `sloptotal/multilingual-fast-ai-detector` (MIT, EN+TR, ~326 MB INT8 ONNX, WASM) and `onnx-community/tmr-ai-text-detector-ONNX` (MIT, EN, ~120 MB INT8 ONNX, WASM).
- **Open-Weight Humanizers:** `21amd21/hip-humanizer-web` (Apache-2.0, EN Qwen3-0.6B, ~371 MB, WebGPU or WASM) and `ekremcet/humanizer-tr` (Apache-2.0, TR Qwen3-1.7B, ~1.52 GB Q4F16 ONNX, requires WebGPU).

When a detector is cached, Hybrid (Gemini) mode automatically uses it to score source & output and run a targeted repair pass (`POST /api/humanize/repair`) when needed. Visitors who prefer not to download any model can continue using Hybrid (Gemini) mode with zero download.

## Optional Server-Side Neural Service (`/hf-space`, Docker)

Because Render Free only provides 512 MB RAM—and Hugging Face now requires **PRO** for Docker `cpu-basic` Spaces (or a 30+ day account for free ZeroGPU)—`/hf-space` is provided as an optional FastAPI microservice for **self-hosted Docker (16 GB+ RAM)**, **local Python**, or **Hugging Face PRO**. It integrates five ungated MIT / Apache-2.0 models:

- **Detectors:** `sloptotal/multilingual-fast-ai-detector` (MIT, EN+TR), `desklib/ai-text-detector-v1.01` (MIT, EN DeBERTa-v3-large), `ads2009/turkish-ai-text-detector-convbert-last` (Apache-2.0, TR ConvBERTurk).
- **Open-Weight Humanizers (lazy-loaded):** `ekremcet/humanizer-tr` (Apache-2.0, TR Qwen3-1.7B ONNX) and `mradermacher/authormist-originality-GGUF` (MIT, EN Qwen2.5-3B RL GGUF).

Setup:
1. Build and run the 4 files from `/hf-space` on any 16 GB+ RAM Docker host (`docker build -t kalem-models . && docker run -p 7860:7860 kalem-models`), or deploy to a **Hugging Face PRO** Docker Space (via `.zip` download in the **Open Source** tab or `.github/workflows/sync-hf-space.yml` using GitHub Variable `HF_DOCKER_SPACE_REPO` — guarded so it skips non-Docker Spaces).
2. Add `HF_SPACE_URL` — and optionally `HF_SPACE_TOKEN` matching `SPACE_API_KEY` — to your Render backend environment variables.

## License

MIT License — see [LICENSE](./LICENSE).
