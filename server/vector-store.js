import 'dotenv/config';
import { QdrantVectorStore } from '@langchain/qdrant';
import { embeddings } from './embeddings.js';

// Keep local vectors separate from the previous hosted embeddings.
export const vectorStore = new QdrantVectorStore(embeddings, {
  url: process.env.QDRANT_URL || 'http://localhost:6333',
  collectionName: 'pdf-bge-small-en-v1-5-ocr-v2',
  collectionConfig: { vectors: { size: 384, distance: 'Cosine' } },
});
