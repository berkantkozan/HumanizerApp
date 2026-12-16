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

## License

MIT License — see [LICENSE](./LICENSE).
