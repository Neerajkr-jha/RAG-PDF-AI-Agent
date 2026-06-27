import 'dotenv/config';
import { Worker } from 'bullmq';
import { HuggingFaceInferenceEmbeddings } from '@langchain/community/embeddings/hf';
import { QdrantVectorStore } from '@langchain/qdrant';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';

const worker = new Worker(
  'file-upload-queue',
  async (job) => {
    console.log(`Processing Job:`, job.id);
    const data = typeof job.data === 'string' ? JSON.parse(job.data) : job.data;

    try {
      const loader = new PDFLoader(data.path);
      const rawDocs = await loader.load();

      const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: 1000,
        chunkOverlap: 200,
      });
      const splitDocs = await splitter.splitDocuments(rawDocs);

      const validDocs = splitDocs.filter(doc => {
        if (!doc.pageContent) return false;
        const cleanText = doc.pageContent.replace(/[\s\n\r\t]/g, '');
        return cleanText.length > 0;
      });

      if (validDocs.length === 0) {
        console.log(`Job ${job.id}: No valid text chunks found after filtering.`);
        return;
      }

      // ✅ Switched to HuggingFace embeddings (384 dims, free)
      const embeddings = new HuggingFaceInferenceEmbeddings({
        apiKey: process.env.HF_API_KEY,
        model: "BAAI/bge-small-en-v1.5",  // 384 dims
      });

      const vectorStore = await QdrantVectorStore.fromExistingCollection(
        embeddings,
        {
          url: 'http://localhost:6333',
          collectionName: 'langchainjs-testing', // ✅ same name as in index.js
        }
      );

      await vectorStore.addDocuments(validDocs);
      console.log(`Job ${job.id}: successfully processed ${validDocs.length} text chunks.`);

    } catch (error) {
      console.error(`Failed to process job ${job.id}:`, error);
      throw error;
    }
  },
  {
    concurrency: 1,  // ✅ lowered to 1 to avoid HF rate limits
    limiter: {
      max: 10,
      duration: 60000,  // 10 requests per minute (HF free tier safe)
    },
    connection: {
      host: 'localhost',
      port: 6379,
    },
  }
);

worker.on('completed', (job) => {
  console.log(`✅ Job ${job.id} completed`);
});

worker.on('failed', (job, err) => {
  console.error(`❌ Job ${job.id} failed:`, err.message);
});