'use strict';
const express = require('express');
const router = express.Router();
const asyncHandler = require('../asyncHandler');
const Report = require('../models/Report');
const Workspace = require('../models/Workspace');
const RFPDocument = require('../models/RFPDocument');
const HistoricalBid = require('../models/HistoricalBid');

// GET /reports — list recent reports (dashboard feed)
router.get('/', asyncHandler(async (req, res) => {
  const limit = parseInt(req.query.limit || '20', 10);
  const reports = await Report.find(
    {},
    'workspaceId overallScore winProbability decision complianceCoverage capabilityGapCount createdAt'
  ).sort({ createdAt: -1 }).limit(limit);

  // Join workspace names
  const withNames = await Promise.all(reports.map(async r => {
    const ws = await Workspace.findById(r.workspaceId, 'name sector rfpType status').lean();
    return { ...r.toObject(), workspace: ws };
  }));
  res.json(withNames);
}));

// GET /reports/:workspaceId — win-probability report
router.get('/:workspaceId', asyncHandler(async (req, res) => {
  const report = await Report.findOne({ workspaceId: req.params.workspaceId });
  if (!report) return res.status(404).json({ error: 'Report not found — analysis may still be running' });
  res.json(report);
}));

// GET /reports/:workspaceId/dashboard — rich dashboard payload (single call for frontend)
router.get('/:workspaceId/dashboard', asyncHandler(async (req, res) => {
  const [workspace, rfpDoc, report] = await Promise.all([
    Workspace.findById(req.params.workspaceId).lean(),
    RFPDocument.findOne({ workspaceId: req.params.workspaceId }).lean(),
    Report.findOne({ workspaceId: req.params.workspaceId }).lean(),
  ]);
  if (!workspace) return res.status(404).json({ error: 'Workspace not found' });

  // Compliance stats
  const checklist = rfpDoc?.complianceChecklist || [];
  const complianceStats = {
    total: checklist.length,
    pass: checklist.filter(c => c.status === 'pass').length,
    partial: checklist.filter(c => c.status === 'partial').length,
    fail: checklist.filter(c => c.status === 'fail').length,
    mandatoryTotal: checklist.filter(c => c.category === 'mandatory').length,
    mandatoryPass: checklist.filter(c => c.category === 'mandatory' && c.status === 'pass').length,
    mandatoryFail: checklist.filter(c => c.category === 'mandatory' && c.status === 'fail').length,
  };

  // Capability match stats
  const matches = rfpDoc?.capabilityMatches || [];
  const matchStats = {
    total: matches.length,
    gapCount: matches.filter(m => m.gapFlag).length,
    strongMatchCount: matches.filter(m => m.matchScore >= 0.7).length,
    avgMatchScore: matches.length
      ? Math.round((matches.reduce((s, m) => s + m.matchScore, 0) / matches.length) * 100) / 100
      : 0,
    topGaps: matches.filter(m => m.gapFlag).slice(0, 5).map(m => ({
      text: m.requirementText,
      note: m.gapNote,
    })),
  };

  // Draft stats
  const drafts = rfpDoc?.draftSections || [];
  const draftStats = {
    total: drafts.length,
    totalWordCount: drafts.reduce((s, d) => s + (d.wordCount || 0), 0),
    avgWordCount: drafts.length
      ? Math.round(drafts.reduce((s, d) => s + (d.wordCount || 0), 0) / drafts.length)
      : 0,
  };

  // Historical comparison for same sector
  const sector = workspace.sector || '';
  const sectorBids = await HistoricalBid.find({ sector: { $regex: sector, $options: 'i' } }).lean();
  const sectorWins = sectorBids.filter(b => b.bidStatus === 'success');
  const sectorInsights = {
    totalBids: sectorBids.length,
    winCount: sectorWins.length,
    lossCount: sectorBids.length - sectorWins.length,
    winRate: sectorBids.length ? Math.round((sectorWins.length / sectorBids.length) * 100) : 0,
    avgWinScore: sectorWins.length
      ? Math.round(sectorWins.reduce((s, b) => s + (b.score || 0), 0) / sectorWins.length)
      : 0,
    avgWinCompliancePct: sectorWins.length
      ? Math.round(sectorWins.reduce((s, b) => s + (b.compliancePct || 0), 0) / sectorWins.length)
      : 0,
    avgWinGaps: sectorWins.length
      ? Math.round(sectorWins.reduce((s, b) => s + (b.gapsFound || 0), 0) / sectorWins.length * 10) / 10
      : 0,
    recentBids: sectorBids.slice(0, 5).map(b => ({
      name: b.name, bidStatus: b.bidStatus, score: b.score,
      budget: b.budget, submissionDate: b.submissionDate,
    })),
  };

  res.json({
    workspace,
    extractedMeta: rfpDoc ? {
      projectTitle: rfpDoc.extractedData?.projectTitle,
      contractingAuthority: rfpDoc.extractedData?.contractingAuthority,
      submissionDeadline: rfpDoc.extractedData?.submissionDeadline,
      estimatedBudget: rfpDoc.extractedData?.estimatedBudget,
      mandatoryRequirementCount: rfpDoc.extractedData?.mandatoryRequirements?.length || 0,
      evaluationCriteriaCount: rfpDoc.extractedData?.evaluationCriteria?.length || 0,
      questionCount: rfpDoc.extractedData?.questions?.length || 0,
      pageCount: rfpDoc.pageCount,
      chunkCount: rfpDoc.chunkCount,
    } : null,
    complianceStats,
    matchStats,
    draftStats,
    report: report || null,
    sectorInsights,
  });
}));

// GET /reports/:workspaceId/full — all raw data in one call
router.get('/:workspaceId/full', asyncHandler(async (req, res) => {
  const [workspace, rfpDocument, report] = await Promise.all([
    Workspace.findById(req.params.workspaceId),
    RFPDocument.findOne({ workspaceId: req.params.workspaceId }),
    Report.findOne({ workspaceId: req.params.workspaceId }),
  ]);
  if (!workspace) return res.status(404).json({ error: 'Workspace not found' });
  res.json({ workspace, rfpDocument, report });
}));

module.exports = router;
