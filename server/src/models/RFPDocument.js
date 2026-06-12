'use strict';
const mongoose = require('mongoose');

const RequirementSchema = new mongoose.Schema({
  reqId: String,
  text: String,
  category: String,   // mandatory | evaluation_criterion | question | general
  weight: Number,
  section: String,
}, { _id: false });

const ComplianceItemSchema = new mongoose.Schema({
  requirementId: String,
  requirementText: String,
  category: String,
  status: { type: String, enum: ['pass', 'partial', 'fail'] },
  evidence: String,
  notes: String,
}, { _id: false });

const CapabilityMatchSchema = new mongoose.Schema({
  requirementId: String,
  requirementText: String,
  matchedCapabilities: [mongoose.Schema.Types.Mixed],
  matchScore: Number,
  gapFlag: Boolean,
  gapNote: String,
}, { _id: false });

const DraftSectionSchema = new mongoose.Schema({
  questionId: String,
  questionText: String,
  draftResponse: String,
  wordCount: Number,
  supportingCapabilities: [String],
}, { _id: false });

const RFPDocumentSchema = new mongoose.Schema({
  workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
  filename: String,
  filePath: String,
  pageCount: Number,
  chunkCount: Number,
  extractedData: {
    projectTitle: String,
    contractingAuthority: String,
    submissionDeadline: String,
    estimatedBudget: String,
    mandatoryRequirements: [RequirementSchema],
    evaluationCriteria: [RequirementSchema],
    questions: [RequirementSchema],
    rawSections: mongoose.Schema.Types.Mixed,
  },
  capabilityMatches: [CapabilityMatchSchema],
  complianceChecklist: [ComplianceItemSchema],
  draftSections: [DraftSectionSchema],
}, { timestamps: true });

module.exports = mongoose.model('RFPDocument', RFPDocumentSchema);
