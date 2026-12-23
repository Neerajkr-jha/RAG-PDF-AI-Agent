import { pipeline } from '@huggingface/transformers';

const batchSize = 8;
let modelPromise;

function getModel() {
  // Share even the first load across concurrent requests. Allow a retry on failure.
  modelPromise ??= pipeline('feature-extraction', 'Xenova/bge-small-en-v1.5', {
    device: 'cpu',
    dtype: 'q8',
  }).catch(error => {
    modelPromise = undefined;
    throw error;
  });
  return modelPromise;
}

async function embedDocuments(texts) {
  const vectors = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const model = await getModel();
    // BGE uses the first token as the representation of the whole passage.
    const output = await model(texts.slice(i, i + batchSize), {
      pooling: 'cls',
      normalize: true,
    });
    vectors.push(...output.tolist());
  }
  return vectors;
}

export const embeddings = {
  embedDocuments,
  async embedQuery(text) {
    const [vector] = await embedDocuments([text]);
    return vector;
  },
};
