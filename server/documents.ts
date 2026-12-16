import fs from 'fs';
import path from 'path';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import PDFDocument from 'pdfkit';
import { getGeminiClient } from './geminiClient.ts';

export interface ParsedDocumentResult {
  fileName: string;
  fileType: 'pdf' | 'docx' | 'txt' | 'md';
  extractedText: string;
  wordCount: number;
}

export async function parseUploadedDocument(
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<ParsedDocumentResult> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.txt') || lower.endsWith('.md') || mimeType.startsWith('text/')) {
    const text = buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
    return {
      fileName,
      fileType: lower.endsWith('.md') ? 'md' : 'txt',
      extractedText: text,
      wordCount: text ? text.split(/\s+/).length : 0,
    };
  }

  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const result = await mammoth.extractRawText({ buffer });
    const text = result.value.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return {
      fileName,
      fileType: 'docx',
      extractedText: text,
      wordCount: text ? text.split(/\s+/).length : 0,
    };
  }

  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
    let extracted = '';
    try {
      const parser = new PDFParse({ data: buffer });
      const textResult = await parser.getText();
      await parser.destroy();
      extracted = (textResult.text || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    } catch {
      extracted = '';
    }

    // Fallback to Gemini native document reader for scanned or complex PDFs
    if (extracted.length < 30 && buffer.length > 0 && buffer.length <= 15 * 1024 * 1024) {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [
          {
            type: 'document',
            mime_type: 'application/pdf',
            data: buffer.toString('base64'),
          },
          {
            type: 'text',
            text: 'Extract all readable text from this PDF document faithfully with original paragraph breaks. Do not summarize or translate. Return only the extracted text.',
          },
        ],
        store: false,
      });
      extracted = (interaction.output_text || '').trim();
    }

    return {
      fileName,
      fileType: 'pdf',
      extractedText: extracted,
      wordCount: extracted ? extracted.split(/\s+/).length : 0,
    };
  }

  throw new Error('Unsupported file type. Please upload a .pdf, .docx, .txt, or .md document.');
}

export async function generateDocxBuffer(title: string, content: string): Promise<Buffer> {
  const paragraphs = content
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const children: Paragraph[] = [];

  if (title.trim()) {
    children.push(
      new Paragraph({
        text: title.trim(),
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 280 },
      })
    );
  }

  for (const para of paragraphs) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: para,
            size: 24, // 12pt
            font: 'Calibri',
          }),
        ],
        spacing: { after: 200, line: 360 }, // 1.5 line spacing
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  return await Packer.toBuffer(doc);
}

export async function generatePdfBuffer(title: string, content: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 64, bottom: 64, left: 64, right: 64 },
        info: {
          Title: title || 'Kalem Studio Document',
          Creator: 'Kalem Studio (MIT Open Source)',
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const serifBoldPath = path.resolve(process.cwd(), 'assets/fonts/DejaVuSerif-Bold.ttf');
      const sansPath = path.resolve(process.cwd(), 'assets/fonts/DejaVuSans.ttf');

      const hasSerifBold = fs.existsSync(serifBoldPath);
      const hasSans = fs.existsSync(sansPath);

      if (title.trim()) {
        if (hasSerifBold) doc.font(serifBoldPath);
        else doc.font('Helvetica-Bold');

        doc.fontSize(18).fillColor('#18181B').text(title.trim(), {
          align: 'left',
          lineGap: 4,
        });
        doc.moveDown(1);
      }

      if (hasSans) doc.font(sansPath);
      else doc.font('Helvetica');

      const paragraphs = content
        .split(/\n\s*\n+/)
        .map((p) => p.trim())
        .filter(Boolean);

      doc.fontSize(11).fillColor('#27272A');
      paragraphs.forEach((para, idx) => {
        doc.text(para, {
          align: 'left',
          lineGap: 5,
        });
        if (idx < paragraphs.length - 1) {
          doc.moveDown(0.75);
        }
      });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
