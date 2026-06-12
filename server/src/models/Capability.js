'use strict';
const mongoose = require('mongoose');

const CapabilitySchema = new mongoose.Schema({
  title: { type: String, required: true },
  sector: { type: String, required: true },
  description: { type: String, required: true },
  certifications: [String],
  yearCompleted: Number,
  contractValue: Number,       // numeric (millions PKR or USD)
  durationMonths: Number,
  clientType: { type: String, enum: ['government', 'private', 'NGO', 'other'] },
  keywords: [String],
}, { timestamps: true });

CapabilitySchema.methods.toEmbeddingText = function () {
  return [
    this.title,
    this.description,
    `Sector: ${this.sector}`,
    `Client: ${this.clientType || 'unknown'}`,
    this.certifications.length ? `Certifications: ${this.certifications.join(', ')}` : '',
    this.keywords.length ? `Keywords: ${this.keywords.join(', ')}` : '',
  ].filter(Boolean).join(' | ');
};

module.exports = mongoose.model('Capability', CapabilitySchema);
