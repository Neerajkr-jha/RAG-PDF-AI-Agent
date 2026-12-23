import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFParse } from 'pdf-parse';
import { createWorker } from 'tesseract.js';
import english from '@tesseract.js-data/eng';

// Scans can have a selectable watermark, so testing for empty text isn't enough.
export function scanCandidates(pages) {
  const keys = pages.map(page => page.text.replace(/\s+/g, ' ').trim());
  const counts = new Map();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return keys.map(key => key.length < 80 || (key.length < 500 && counts.get(key) >= 3));
}

export async function extractPages(source, onProgress = async () => {}) {
  const pdf = new PDFParse({ data: await readFile(source) });
  let ocr;
  try {
    const { pages } = await pdf.getText();
    const scans = scanCandidates(pages);
    const docs = [];
    for (const [index, page] of pages.entries()) {
      const pageNumber = page.num;
      let text = page.text.trim();
      if (scans[index]) {
        ocr ??= await createWorker('eng', 1, {
          langPath: path.join(english.langPath, '..', '4.0.0_best_int'),
          cacheMethod: 'none',
        });
        const image = await pdf.getScreenshot({ partial: [pageNumber], desiredWidth: 1500, imageDataUrl: false });
        const { data } = await ocr.recognize(Buffer.from(image.pages[0].data));
        const recognized = data.text.trim();
        if (recognized.length > text.length || text.length >= 80) text = recognized;
        await onProgress(Math.round(75 * (index + 1) / pages.length));
      }
      if (text) docs.push({ pageContent: text, metadata: { source, loc: { pageNumber } } });
    }
    return docs;
  } finally {
    await ocr?.terminate();
    await pdf.destroy();
  }
}
