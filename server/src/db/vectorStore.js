'use strict';
/**
 * Vector store backed by MongoDB.
 * Embeddings are generated with @xenova/transformers (all-MiniLM-L6-v2, runs locally).
 * Similarity search uses cosine distance computed in JS — no external vector DB needed.
 */
const mongoose = require('mongoose');

// ── Embedding schema (shared collection) ─────────────────────────────────────
const EmbeddingSchema = new mongoose.Schema({
  refId: { type: String, required: true },
  namespace: { type: String, required: true }, // 'capability' | 'rfp_<workspaceId>'
  text: String,
  vector: [Number],
  metadata: mongoose.Schema.Types.Mixed,
});
EmbeddingSchema.index({ refId: 1, namespace: 1 }, { unique: true });
const Embedding = mongoose.model('Embedding', EmbeddingSchema);

// ── Lazy model loader ─────────────────────────────────────────────────────────
let _extractor = null;
async function getExtractor() {
  if (!_extractor) {
    console.log('[VectorStore] Loading embedding model (first use — may take a moment)...');
    const { pipeline } = await import('@xenova/transformers');
    _extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { quantized: true });
    console.log('[VectorStore] Embedding model ready.');
  }
  return _extractor;
}

async function embed(texts) {
  const extractor = await getExtractor();
  const results = [];
  for (const text of texts) {
    const output = await extractor(text, { pooling: 'mean', normalize: true });
    results.push(Array.from(output.data));
  }
  return results;
}

function cosineSim(a, b) {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-10);
}

// ── Upsert ────────────────────────────────────────────────────────────────────
async function upsertVectors(collectionName, records) {
  // records: [{ id, text, metadata }]
  const texts = records.map(r => r.text);
  const vectors = await embed(texts);
  const ops = records.map((r, i) => ({
    updateOne: {
      filter: { refId: r.id, namespace: collectionName },
      update: { $set: { text: r.text, vector: vectors[i], metadata: r.metadata || {} } },
      upsert: true,
    },
  }));
  await Embedding.bulkWrite(ops);
}

// ── Query ─────────────────────────────────────────────────────────────────────
async function queryVectors(collectionName, queryText, topK = 5) {
  const [queryVec] = await embed([queryText]);
  const all = await Embedding.find({ namespace: collectionName }).lean();
  const scored = all.map(doc => ({
    id: doc.refId,
    text: doc.text,
    metadata: doc.metadata,
    score: cosineSim(queryVec, doc.vector),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

// ── Delete by collection prefix ───────────────────────────────────────────────
async function deleteCollection(collectionName) {
  await Embedding.deleteMany({ namespace: collectionName });
}

module.exports = { upsertVectors, queryVectors, deleteCollection };
