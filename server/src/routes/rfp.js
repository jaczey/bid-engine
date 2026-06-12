'use strict';
const express = require('express');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const config = require('../config');
const asyncHandler = require('../asyncHandler');
const router = express.Router({ mergeParams: true });

const Workspace = require('../models/Workspace');
const RFPDocument = require('../models/RFPDocument');
const Report = require('../models/Report');

const { processDocument } = require('../services/documentProcessor');
const extractionAgent = require('../agents/extractionAgent');
const matchingAgent = require('../agents/matchingAgent');
const draftingAgent = require('../agents/draftingAgent');
const scoringAgent = require('../agents/scoringAgent');

const storage = multer.diskStorage({
  destination: config.uploadDir,
  filename: (req, file, cb) => cb(null, `${uuidv4()}${path.extname(file.originalname)}`),
});
const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.docx', '.doc'];
    cb(null, allowed.includes(path.extname(file.originalname).toLowerCase()));
  },
});

async function runPipeline(workspaceId, filePath, filename, sector) {
  try {
    await Workspace.findByIdAndUpdate(workspaceId, { status: 'processing' });

    const { pageCount, chunkCount, sections } = await processDocument(workspaceId, filePath);
    const extracted = await extractionAgent.run(workspaceId, sections);
    const { matches, checklist } = await matchingAgent.run(extracted);
    const drafts = await draftingAgent.run(extracted);
    const reportData = await scoringAgent.run({ workspaceId, extracted, matches, checklist, sector });

    const rfpDoc = await RFPDocument.create({
      workspaceId, filename, filePath, pageCount, chunkCount,
      extractedData: extracted,
      capabilityMatches: matches,
      complianceChecklist: checklist,
      draftSections: drafts,
    });

    const report = await Report.create({ ...reportData, workspaceId });

    await Workspace.findByIdAndUpdate(workspaceId, {
      status: 'ready',
      documentId: rfpDoc._id,
      reportId: report._id,
    });
  } catch (err) {
    console.error('[Pipeline error]', err);
    await Workspace.findByIdAndUpdate(workspaceId, { status: 'error' });
  }
}

router.post('/upload', upload.single('file'), asyncHandler(async (req, res) => {
  const ws = await Workspace.findById(req.params.workspaceId);
  if (!ws) return res.status(404).json({ error: 'Workspace not found' });
  if (!req.file) return res.status(400).json({ error: 'No valid file uploaded (.pdf, .docx)' });

  runPipeline(ws._id.toString(), req.file.path, req.file.originalname, ws.sector);

  res.status(202).json({
    message: 'Document uploaded. Analysis started.',
    workspaceId: ws._id,
    status: 'processing',
  });
}));

router.get('/document', asyncHandler(async (req, res) => {
  const doc = await RFPDocument.findOne({ workspaceId: req.params.workspaceId });
  if (!doc) return res.status(404).json({ error: 'Document not found — analysis may still be running' });
  res.json(doc);
}));

router.get('/compliance', asyncHandler(async (req, res) => {
  const doc = await RFPDocument.findOne({ workspaceId: req.params.workspaceId }, 'complianceChecklist');
  if (!doc) return res.status(404).json({ error: 'No document found' });
  res.json(doc.complianceChecklist);
}));

router.get('/draft', asyncHandler(async (req, res) => {
  const doc = await RFPDocument.findOne({ workspaceId: req.params.workspaceId }, 'draftSections');
  if (!doc) return res.status(404).json({ error: 'No document found' });
  res.json(doc.draftSections);
}));

router.patch('/draft/:questionId', asyncHandler(async (req, res) => {
  const { draftResponse } = req.body;
  if (!draftResponse) return res.status(400).json({ error: 'draftResponse is required' });
  const result = await RFPDocument.findOneAndUpdate(
    { workspaceId: req.params.workspaceId, 'draftSections.questionId': req.params.questionId },
    { $set: { 'draftSections.$.draftResponse': draftResponse } },
    { new: true }
  );
  if (!result) return res.status(404).json({ error: 'Draft section not found' });
  res.json({ updated: true });
}));

router.get('/matches', asyncHandler(async (req, res) => {
  const doc = await RFPDocument.findOne({ workspaceId: req.params.workspaceId }, 'capabilityMatches');
  if (!doc) return res.status(404).json({ error: 'No document found' });
  res.json(doc.capabilityMatches);
}));

module.exports = router;
