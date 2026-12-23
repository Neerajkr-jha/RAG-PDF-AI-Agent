import { createHash } from 'node:crypto';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { extractPages } from './extract.js';
import { vectorStore } from './vector-store.js';

export async function indexPdf(source, progress = async () => {}) {
  const pages = await extractPages(source, progress);
  const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 1000, chunkOverlap: 180 });
  const chunks = await splitter.splitDocuments(pages);
  if (!chunks.length) throw new Error('No readable text');
  for (const [index, chunk] of chunks.entries()) {
    chunk.metadata.index = index;
    // Stable point IDs keep retries from adding duplicate passages.
    chunk.id = createHash('sha256').update(JSON.stringify([source, index])).digest('hex').slice(0, 32);
  }
  for (let i = 0; i < chunks.length; i += 32) {
    await progress(75 + Math.floor(24 * i / chunks.length));
    await vectorStore.addDocuments(chunks.slice(i, i + 32));
  }
  return { pages: pages.length, chunks: chunks.length };
}
