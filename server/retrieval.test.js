import assert from 'node:assert/strict';
import test from 'node:test';
import { scanCandidates } from './extract.js';
import { retrieve } from './retrieval.js';

test('detects repeated watermark text even when every page has selectable text', () => {
  const pages = Array.from({ length: 62 }, () => ({ text: 'watermark '.repeat(14) }));
  assert.ok(scanCandidates(pages).every(Boolean));
  assert.deepEqual(scanCandidates([{ text: '' }, { text: 'a paragraph '.repeat(30) }]), [true, false]);
});

function fixture(count) {
  const points = Array.from({ length: count }, (_, i) => ({
    payload: {
      content: (i === 34 ? 'ZEBRA-991' : 'Sample section') + ' text'.repeat(150),
      metadata: { index: i, source: 'notes', loc: { pageNumber: i + 1 } },
    },
  })).reverse();
  function check(filter) {
    assert.deepEqual(filter.must[0], { key: 'metadata.source', match: { value: 'notes' } });
  }
  return {
    client: {
      async scroll(name, { filter, offset = 0 }) {
        check(filter);
        const range = filter.must[1]?.range;
        const rows = range ? points.filter(({ payload }) => {
          const n = payload.metadata.loc.pageNumber;
          return n >= range.gte && n <= range.lte;
        }) : points;
        return { points: rows.slice(offset, offset + 20), next_page_offset: offset + 20 < rows.length ? offset + 20 : null };
      },
    },
    async similaritySearch(question, k, filter) {
      check(filter);
      return [{ metadata: { index: 0 } }];
    },
  };
}

test('short documents include every passage in order', async () => {
  const docs = await retrieve(fixture(4), 'notes', 'Describe the work experience');
  assert.deepEqual(docs.map(d => d.metadata.index), [0, 1, 2, 3]);
});

test('overview covers every page and respects the input budget', async () => {
  const docs = await retrieve(fixture(62), 'notes', 'Summarize this PDF');
  assert.equal(new Set(docs.map(d => d.metadata.loc.pageNumber)).size, 62);
  assert.ok(docs.reduce((sum, d) => sum + d.pageContent.length + 20, 0) <= 12500);
});

test('hybrid retrieval finds rare exact matches and semantic neighbors', async () => {
  const docs = await retrieve(fixture(62), 'notes', 'Find ZEBRA-991 in this PDF');
  const pages = docs.map(d => d.metadata.loc.pageNumber);
  for (const n of [1, 34, 35, 36]) assert.ok(pages.includes(n));
  assert.ok(pages.length < 62);
});

test('explicit page ranges never return other pages', async () => {
  const docs = await retrieve(fixture(62), 'notes', 'Explain pages 34-36');
  assert.deepEqual(docs.map(d => d.metadata.loc.pageNumber), [34, 35, 36]);
  assert.deepEqual(await retrieve(fixture(62), 'notes', 'Explain page 100'), []);
});
