'use strict';
const mongoose = require('mongoose');

const HistoricalBidSchema = new mongoose.Schema({
  bidId: { type: String, unique: true },          // e.g. "BID-0001"
  name: { type: String, required: true },          // client / organization name
  department: { type: String, required: true },    // e.g. "Ministry of Defence"
  sector: { type: String, required: true },        // Construction | IT Services | Logistics | etc.
  budget: { type: String, required: true },        // display string e.g. "PKR 312M"
  budgetValue: Number,                             // numeric millions for scoring math
  bidStatus: {                                     // user-facing status
    type: String,
    enum: ['success', 'failure'],
    required: true,
  },
  score: Number,                                   // evaluation score 0-100
  responseTimeHrs: Number,                         // hours taken to prepare bid
  compliancePct: Number,                           // compliance coverage %
  docPages: Number,                                // RFP document page count
  gapsFound: Number,                               // capability gaps identified
  bidManager: String,                              // person responsible
  submissionDate: Date,
  notes: String,
}, { timestamps: true });

// Auto-generate bidId if not provided
HistoricalBidSchema.pre('save', async function (next) {
  if (!this.bidId) {
    const count = await this.constructor.countDocuments();
    this.bidId = `BID-${String(count + 1).padStart(4, '0')}`;
  }
  next();
});

module.exports = mongoose.model('HistoricalBid', HistoricalBidSchema);
