import test from 'node:test';
import assert from 'node:assert/strict';
import { embeddings } from './embeddings.js';

test('local BGE produces normalized, searchable vectors across batches', async () => {
  assert.deepEqual(await embeddings.embedDocuments([]), []);
  const passages = [
    ...Array(8).fill('Apples and pears grow in orchards.'),
    'Paris is the capital city of France.',
  ];
  const [docs, query] = await Promise.all([
    embeddings.embedDocuments(passages),
    embeddings.embedQuery('What is the capital of France?'),
  ]);
  assert.equal(docs.length, passages.length);
  for (const vector of [...docs, query]) {
    assert.equal(vector.length, 384);
    assert.ok(Math.abs(Math.hypot(...vector) - 1) < 1e-5);
  }
  const score = vector => vector.reduce((sum, x, i) => sum + x * query[i], 0);
  assert.ok(score(docs.at(-1)) > score(docs[0]));
});
