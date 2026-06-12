'use strict';
const express = require('express');
const router = express.Router();
const asyncHandler = require('../asyncHandler');
const Workspace = require('../models/Workspace');
const { deleteCollection } = require('../db/vectorStore');

router.post('/', asyncHandler(async (req, res) => {
  const { name, rfpType = 'RFP', sector, description } = req.body;
  if (!name || !sector) return res.status(400).json({ error: 'name and sector are required' });
  const ws = await Workspace.create({ name, rfpType, sector, description });
  res.status(201).json(ws);
}));

router.get('/', asyncHandler(async (req, res) => {
  const workspaces = await Workspace.find().sort({ createdAt: -1 });
  res.json(workspaces);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const ws = await Workspace.findById(req.params.id);
  if (!ws) return res.status(404).json({ error: 'Workspace not found' });
  res.json(ws);
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const ws = await Workspace.findByIdAndDelete(req.params.id);
  if (!ws) return res.status(404).json({ error: 'Workspace not found' });
  await deleteCollection(`rfp_${req.params.id}`);
  res.status(204).send();
}));

module.exports = router;
