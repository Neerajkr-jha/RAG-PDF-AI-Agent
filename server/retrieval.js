// Reserve space for instructions and the answer under the hosted model's token limit.
const budget = 12500;
const page = doc => doc.metadata.loc.pageNumber;
const cost = doc => doc.pageContent.length + 20;
const words = text => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

export async function retrieve(store, source, question) {
  const filter = { must: [{ key: 'metadata.source', match: { value: source } }] };
  const range = question.match(/\b(?:pages?|pp?\.)\s*#?(\d+)(?:\s*(?:-|–|to)\s*(\d+))?/i);
  if (range) filter.must.push({
    key: 'metadata.loc.pageNumber',
    range: { gte: Number(range[1]), lte: Number(range[2] ?? range[1]) },
  });
  const chunks = [];
  let offset;
  do {
    const result = await store.client.scroll(store.collectionName, {
      filter, limit: 128, offset, with_payload: true, with_vector: false,
    });
    for (const { payload } of result.points) {
      chunks.push({ pageContent: payload.content, metadata: payload.metadata });
    }
    offset = result.next_page_offset;
  } while (offset != null);
  chunks.sort((a, b) => a.metadata.index - b.metadata.index);
  if (chunks.reduce((sum, doc) => sum + cost(doc), 0) <= budget) return chunks;

  const overview = /\b(summary|overview|everything|all (topics|chapters|sections|units)|main (ideas|topics|points)|table of contents|entire|whole)\b|\b(pdf|document|notes|file)\s+(?:is )?(?:about|cover|contain)|\b(about|explain|describe|summari[sz]e) (this |the |my )?(pdf|document|notes|file)\b|^(summari[sz]e|what('s| is) in (this|the) (pdf|document|file))\W*$/i;
  if (overview.test(question) || /^(?:please )?(?:tell me |explain )?(?:all )?about (?:this |the |my )?(?:pdf|document|notes|file)\b/i.test(question)
    || (range && /^(?:explain|describe|summarize)?\W*$/i.test(question.replace(range[0], '').trim()))) {
    return outline(chunks);
  }

  // Combine dense ranking with exact matches for names, numbers and acronyms.
  const semantic = await store.similaritySearch(question, 24, filter);
  const terms = [...new Set(words(question))];
  const sets = chunks.map(doc => new Set(words(doc.pageContent)));
  const weights = terms.map(term => Math.log((chunks.length + 1) /
    (1 + sets.filter(set => set.has(term)).length)));
  const ranks = new Map(semantic.map((doc, i) => [doc.metadata.index, i]));
  const ranked = chunks.map((doc, i) => {
    const rank = ranks.get(doc.metadata.index);
    const exact = terms.reduce((sum, term, j) => sum + (sets[i].has(term) ? weights[j] : 0), 0);
    return { i, score: exact + (rank == null ? 0 : 6 / (1 + rank / 4)) };
  }).sort((a, b) => b.score - a.score);

  const selected = new Set();
  let remaining = budget;
  function add(i) {
    if (!chunks[i] || selected.has(i) || cost(chunks[i]) > remaining) return;
    remaining -= cost(chunks[i]);
    selected.add(i);
  }
  for (const { i } of ranked.slice(0, 7)) add(i);
  for (const { i } of ranked.slice(0, 4)) {
    add(i + 1);
    add(i - 1);
  }
  for (const { i } of ranked) add(i);
  return chunks.filter((_, i) => selected.has(i));
}

function outline(chunks) {
  const pages = new Map();
  for (const doc of chunks) {
    const number = page(doc);
    if (!pages.has(number)) pages.set(number, { ...doc, pageContent: '' });
    pages.get(number).pageContent += doc.pageContent + '\n';
  }
  const all = [...pages.values()];
  const count = Math.min(100, all.length);
  const width = Math.floor(budget / count) - 20;
  return Array.from({ length: count }, (_, i) => {
    const doc = all[Math.round(i * (all.length - 1) / Math.max(1, count - 1))];
    const lines = doc.pageContent.split('\n').map(s => s.trim()).filter(Boolean);
    const headings = lines.filter(s => s.length < 105 &&
      (/^(que\b|unit\b|chapter\b)|[?:]$/i.test(s) || /^[A-Z][A-Z ]{5,}$/.test(s)));
    return { ...doc, pageContent: [...new Set([...headings, ...lines])].join(' ').slice(0, width) };
  });
}
