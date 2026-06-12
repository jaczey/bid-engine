'use strict';
require('dotenv').config();

module.exports = {
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  mongoUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/bid_engine',
  port: parseInt(process.env.PORT || '3001', 10),
  uploadDir: process.env.UPLOAD_DIR || './uploads',
  maxChunkSize: parseInt(process.env.MAX_CHUNK_SIZE || '1500', 10),
  chunkOverlap: parseInt(process.env.CHUNK_OVERLAP || '200', 10),
  topKCapabilities: parseInt(process.env.TOP_K_CAPABILITIES || '5', 10),
  claudeModel: process.env.CLAUDE_MODEL || 'claude-sonnet-4-6',
};
