import 'dotenv/config';
import { Worker } from 'bullmq';
import { indexPdf } from './index-pdf.js';

const worker = new Worker(
  'file-upload-queue',
  async (job) => {
    const data = typeof job.data === 'string' ? JSON.parse(job.data) : job.data;
    const result = await indexPdf(data.path, value => job.updateProgress(value));
    console.log(`Job ${job.id}: successfully processed ${result.chunks} text chunks.`);
    return result;
  },
  {
    concurrency: 1,
    // Allow time for CPU inference on a cold start before declaring a stall.
    lockDuration: 120000,
    lockRenewTime: 15000,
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
