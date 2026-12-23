import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';

function ownedData(job, owner) {
  if (!job || !owner) return null;
  const data = typeof job.data === 'string' ? JSON.parse(job.data) : job.data;
  return data.owner === owner ? data : null;
}

export async function ownedJob(queue, id, owner) {
  if (typeof id !== 'string' || !/^\d+$/.test(id)) return null;
  const job = await queue.getJob(id);
  const data = ownedData(job, owner);
  return data ? { job, data } : null;
}

export function documentRoutes(queue, store, directory = 'uploads') {
  mkdirSync(directory, { recursive: true });
  const router = Router();
  const upload = multer({
    storage: multer.diskStorage({
      destination: directory,
      filename: (req, file, done) => done(null, randomUUID() + '.pdf'),
    }),
    fileFilter: (req, file, done) => done(null, file.mimetype === 'application/pdf'),
  });

  router.post('/upload/pdf', upload.single('pdf'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Select a PDF.' });
    try {
      const job = await queue.add('file-ready', {
        owner: req.owner, filename: req.file.originalname, path: req.file.path,
      });
      res.status(202).json({ jobId: job.id });
    } catch (error) {
      await unlink(req.file.path);
      throw error;
    }
  });

  router.get('/documents', async (req, res) => {
    const jobs = await queue.getJobs(['completed', 'failed', 'active', 'waiting', 'delayed']);
    const docs = [];
    for (const job of jobs) {
      const data = ownedData(job, req.owner);
      if (data) docs.push({
        id: job.id, name: data.filename, state: await job.getState(),
        progress: job.progress, pages: job.returnvalue?.pages, created: job.timestamp,
      });
    }
    res.json(docs.sort((a, b) => b.created - a.created));
  });

  router.get('/upload/pdf/:id', async (req, res) => {
    const item = await ownedJob(queue, req.params.id, req.owner);
    if (!item) return res.status(404).json({ error: 'PDF not found.' });
    const state = await item.job.getState();
    res.json({ state, progress: state === 'completed' ? 100 : item.job.progress });
  });

  router.delete('/documents/:id', async (req, res) => {
    const item = await ownedJob(queue, req.params.id, req.owner);
    if (!item) return res.status(404).json({ error: 'PDF not found.' });
    const { job, data } = item;
    if (!['completed', 'failed'].includes(await job.getState())) {
      return res.status(409).json({ error: 'Wait for indexing to finish before removing this PDF.' });
    }
    // Only remove a server-generated file directly under the upload directory.
    const target = path.resolve(data.path);
    if (path.dirname(target) !== path.resolve(directory) ||
        !/^[a-f0-9-]{36}\.pdf$/.test(path.basename(target))) {
      return res.status(409).json({ error: 'Invalid upload path.' });
    }
    const { collections } = await store.client.getCollections();
    if (collections.some(c => c.name === store.collectionName)) {
      await store.client.delete(store.collectionName, {
        wait: true, filter: { must: [{ key: 'metadata.source', match: { value: data.path } }] },
      });
    }
    try {
      await unlink(target);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await job.remove();
    res.sendStatus(204);
  });
  return router;
}
