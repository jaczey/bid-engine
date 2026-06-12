'use strict';
const mongoose = require('mongoose');

const WorkspaceSchema = new mongoose.Schema({
  name: { type: String, required: true },
  rfpType: { type: String, enum: ['RFP', 'RFQ', 'Tender'], default: 'RFP' },
  sector: { type: String, required: true },
  description: String,
  status: {
    type: String,
    enum: ['created', 'processing', 'ready', 'error'],
    default: 'created',
  },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RFPDocument' },
  reportId: { type: mongoose.Schema.Types.ObjectId, ref: 'Report' },
}, { timestamps: true });

module.exports = mongoose.model('Workspace', WorkspaceSchema);
