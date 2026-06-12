'use strict';
const express = require('express');
const router = express.Router();
const asyncHandler = require('../asyncHandler');
const Capability = require('../models/Capability');
const { upsertVectors } = require('../db/vectorStore');

async function syncToVectors(caps) {
  const records = caps.map(cap => ({
    id: cap._id.toString(),
    text: cap.toEmbeddingText(),
    metadata: { sector: cap.sector, clientType: cap.clientType, contractValue: cap.contractValue },
  }));
  await upsertVectors('capability', records);
}

router.post('/', asyncHandler(async (req, res) => {
  const cap = await Capability.create(req.body);
  await syncToVectors([cap]);
  res.status(201).json(cap);
}));

router.post('/bulk', asyncHandler(async (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Body must be an array' });
  const caps = await Capability.insertMany(req.body);
  await syncToVectors(caps);
  res.status(201).json({ inserted: caps.length });
}));

router.get('/', asyncHandler(async (req, res) => {
  const query = req.query.sector
    ? { sector: { $regex: req.query.sector, $options: 'i' } }
    : {};
  const caps = await Capability.find(query).limit(parseInt(req.query.limit || '50', 10));
  res.json(caps);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const cap = await Capability.findById(req.params.id);
  if (!cap) return res.status(404).json({ error: 'Capability not found' });
  res.json(cap);
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const cap = await Capability.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!cap) return res.status(404).json({ error: 'Capability not found' });
  await syncToVectors([cap]);
  res.json(cap);
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const cap = await Capability.findByIdAndDelete(req.params.id);
  if (!cap) return res.status(404).json({ error: 'Capability not found' });
  res.status(204).send();
}));

module.exports = router;
