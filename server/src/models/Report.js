'use strict';
const mongoose = require('mongoose');

const CriterionScoreSchema = new mongoose.Schema({
  criterion: String,
  score: Number,    // 0-100
  weight: Number,   // 0-1
  notes: String,
}, { _id: false });

const ReportSchema = new mongoose.Schema({
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
  overallScore: Number,          // weighted 0-100
  winProbability: Number,        // 0-1
  decision: { type: String, enum: ['GO', 'NO-GO', 'CONDITIONAL'] },
  decisionRationale: String,
  criteriaScores: [CriterionScoreSchema],
  complianceCoverage: Number,    // %
  capabilityGapCount: Number,
  similarBidsCount: Number,
  historicalWinRate: Number,     // 0-1
  riskFlags: [String],
  strengths: [String],
}, { timestamps: true });

module.exports = mongoose.model('Report', ReportSchema);
