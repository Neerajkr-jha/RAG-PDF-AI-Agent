import test from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtemp, rmdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { documentRoutes, ownedJob } from './documents.js';

test('only the uploader can list, query or remove a file and its passages', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'folio-test-'));
  const jobs = new Map();
  const queue = {
    async add(name, data) {
      const id = String(jobs.size + 1);
      const job = { id, data, getState: async () => 'completed', remove: () => jobs.delete(id) };
      jobs.set(id, job);
      return job;
    },
    getJobs: () => [...jobs.values()],
    getJob: id => jobs.get(id),
  };
  const deleted = [];
  const store = {
    collectionName: 'test',
    client: {
      getCollections: async () => ({ collections: [{ name: 'test' }] }),
      delete: async (name, options) => deleted.push([name, options]),
    },
  };
  const app = express();
  app.use((req, res, next) => { req.owner = req.headers['x-test-user']; next(); });
  app.use(documentRoutes(queue, store, dir));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const call = (owner, path, options) => fetch('http://127.0.0.1:' + server.address().port + path, {
    ...options, headers: { 'x-test-user': owner },
  });
  for (const person of ['a', 'b']) {
    const body = new FormData();
    body.append('pdf', new Blob(['%PDF-test'], { type: 'application/pdf' }), 'same.pdf');
    assert.equal((await call(person, '/upload/pdf', { method: 'POST', body })).status, 202);
  }
  const first = jobs.get('1').data.path;
  const second = jobs.get('2').data.path;
  assert.notEqual(first, second);
  const docs = await (await call('a', '/documents')).json();
  assert.deepEqual(docs.map(d => d.id), ['1']);
  assert.equal(await ownedJob(queue, '1', 'b'), null);
  assert.equal((await call('b', '/upload/pdf/1')).status, 404);
  const remove = (owner, id) => call(owner, '/documents/' + id, { method: 'DELETE' });
  assert.equal((await remove('b', 1)).status, 404);
  jobs.get('1').getState = async () => 'active';
  assert.equal((await remove('a', 1)).status, 409);
  assert.equal(deleted.length, 0);
  await stat(first);
  jobs.get('1').getState = async () => 'completed';
  assert.equal((await remove('a', 1)).status, 204);
  assert.deepEqual(deleted, [['test', {
    wait: true, filter: { must: [{ key: 'metadata.source', match: { value: first } }] },
  }]]);
  assert.equal(jobs.has('1'), false);
  await assert.rejects(stat(first), { code: 'ENOENT' });
  await stat(second);
  assert.equal((await remove('b', 2)).status, 204);
  await rmdir(dir);
});
