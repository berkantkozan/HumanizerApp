import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { analyzeStylometry } from './src/shared/stylometry.ts';
import { humanizeDocument, humanizeParagraph } from './server/humanizer.ts';
import { generateDocxBuffer, generatePdfBuffer, parseUploadedDocument } from './server/documents.ts';
import { getRagIndexStats, queryStyleRag, searchRagCorpus } from './server/ragEngine.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function extractApiErrorMessage(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : 'Unexpected server error';
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'Gemini API key is missing or invalid. Please configure GEMINI_API_KEY in your server environment.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'API rate limit reached. Please wait a moment and try again.',
    };
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.toLowerCase().includes('high demand')) {
    return {
      status: 503,
      message: 'AI models are experiencing a temporary demand spike. Please try again in a few seconds.',
    };
  }
  if (msg.includes('REQUEST_TIMEOUT')) {
    return {
      status: 504,
      message: 'The AI model took too long to respond. Please try again.',
    };
  }
  return { status: 500, message: msg };
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '4mb' }));

  // Allow browser extension requests to API endpoints
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'kalem-studio' });
  });

  app.get('/api/rag/stats', (_req, res) => {
    const stats = getRagIndexStats();
    if (!stats) {
      res.status(404).json({ error: 'Style-RAG index is not built yet.' });
      return;
    }
    res.json(stats);
  });

  app.get('/api/rag/corpus', (req, res) => {
    const lang = req.query.lang === 'tr' || req.query.lang === 'en' ? req.query.lang : 'all';
    const label = req.query.label === 'human' || req.query.label === 'ai' ? req.query.label : 'all';
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 8;
    res.json(searchRagCorpus({ lang, label, query, limit: Number.isFinite(limit) ? limit : 8 }));
  });

  app.post('/api/analyze', async (req, res) => {
    try {
      const { text, language, register } = req.body as {
        text?: string;
        language?: 'auto' | 'tr' | 'en';
        register?: 'academic' | 'editorial' | 'technical' | 'conversational';
      };
      if (!text || typeof text !== 'string') {
        res.status(400).json({ error: 'Text is required for analysis.' });
        return;
      }
      const forcedLang = language === 'tr' || language === 'en' ? language : undefined;
      const result = analyzeStylometry(text, forcedLang);
      const rag = await queryStyleRag({
        text,
        lang: result.metrics.detectedLanguage,
        register: register || 'academic',
        includeEmbedding: true,
      });
      res.json({
        ...result,
        ragAudit: rag?.audit,
      });
    } catch (err) {
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/humanize', async (req, res) => {
    try {
      const { text, language, register, depth, preserveCitations, userVoiceSample } = req.body;
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Please provide text to humanize.' });
        return;
      }
      if (text.length > 45000) {
        res.status(400).json({ error: 'Text exceeds 45,000 character limit per request.' });
        return;
      }
      const safeVoiceSample =
        typeof userVoiceSample === 'string' ? userVoiceSample.trim().slice(0, 6000) : undefined;

      const result = await humanizeDocument({
        text,
        language,
        register,
        depth,
        preserveCitations,
        userVoiceSample: safeVoiceSample,
      });
      res.json(result);
    } catch (err) {
      console.error('Humanize error:', err);
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/humanize/paragraph', async (req, res) => {
    try {
      const { paragraph, language, register, preserveCitations, userVoiceSample } = req.body;
      if (!paragraph || typeof paragraph !== 'string' || !paragraph.trim()) {
        res.status(400).json({ error: 'Paragraph text is required.' });
        return;
      }
      const safeVoiceSample =
        typeof userVoiceSample === 'string' ? userVoiceSample.trim().slice(0, 6000) : undefined;
      const result = await humanizeParagraph({
        paragraph,
        language,
        register,
        preserveCitations,
        userVoiceSample: safeVoiceSample,
      });
      res.json(result);
    } catch (err) {
      console.error('Paragraph re-roll error:', err);
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/documents/parse', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No document file provided.' });
        return;
      }
      const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const parsed = await parseUploadedDocument(originalName, file.mimetype, file.buffer);
      if (!parsed.extractedText) {
        res.status(422).json({
          error: 'Could not extract readable text from this document. Try pasting the text directly.',
        });
        return;
      }
      res.json(parsed);
    } catch (err) {
      console.error('Document parse error:', err);
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/documents/export', async (req, res) => {
    try {
      const { format, title, content, asBase64 } = req.body as {
        format?: 'docx' | 'pdf' | 'txt';
        title?: string;
        content?: string;
        asBase64?: boolean;
      };

      if (!content || typeof content !== 'string' || !content.trim()) {
        res.status(400).json({ error: 'Document content is required for export.' });
        return;
      }

      const safeTitle = (title || 'kalem-humanized').trim();
      const slug = safeTitle
        .toLowerCase()
        .replace(/[^a-z0-9ğüşöçıİĞÜŞÖÇ\s-]/gi, '')
        .replace(/\s+/g, '-')
        .slice(0, 60) || 'kalem-humanized';

      let buffer: Buffer;
      let mimeType: string;
      let fileName: string;

      if (format === 'docx') {
        buffer = await generateDocxBuffer(safeTitle, content);
        mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        fileName = `${slug}.docx`;
      } else if (format === 'pdf') {
        buffer = await generatePdfBuffer(safeTitle, content);
        mimeType = 'application/pdf';
        fileName = `${slug}.pdf`;
      } else {
        buffer = Buffer.from(content, 'utf8');
        mimeType = 'text/plain; charset=utf-8';
        fileName = `${slug}.txt`;
      }

      if (asBase64) {
        res.json({
          fileName,
          mimeType,
          base64: buffer.toString('base64'),
        });
        return;
      }

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
      res.send(buffer);
    } catch (err) {
      console.error('Document export error:', err);
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kalem Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
