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
   - If configuring manually:
     - **Build Command**: `npm install --include=dev && npm run build`
     - **Start Command**: `NODE_ENV=production npx tsx server.ts`
     - **Health Check Path**: `/api/health`
3. Add environment variable `GEMINI_API_KEY` with your free-tier key.
4. Once deployed, copy your `https://<your-app>.onrender.com` URL and either set `VITE_API_BASE_URL` in GitHub Repository Variables (for `gh-pages`) or paste it into the app's **Open Source** tab.

## License

MIT License — see [LICENSE](./LICENSE).
