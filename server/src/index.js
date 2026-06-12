'use strict';
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const config = require('./config');
const { connectDB } = require('./db/mongodb');

const workspacesRouter = require('./routes/workspaces');
const rfpRouter = require('./routes/rfp');
const capabilitiesRouter = require('./routes/capabilities');
const historicalBidsRouter = require('./routes/historicalBids');
const reportsRouter = require('./routes/reports');

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Ensure upload dir exists
fs.mkdirSync(config.uploadDir, { recursive: true });

// Routes
app.use('/workspaces', workspacesRouter);
app.use('/workspaces/:workspaceId/rfp', rfpRouter);
app.use('/capabilities', capabilitiesRouter);
app.use('/historical-bids', historicalBidsRouter);
app.use('/reports', reportsRouter);

app.get('/health', (req, res) => res.json({ status: 'ok', model: config.claudeModel }));

// Global error handler
app.use((err, req, res, next) => {
  console.error('[Error]', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

async function start() {
  await connectDB();
  app.listen(config.port, () => {
    console.log(`[Server] Bid Engine API running on http://localhost:${config.port}`);
    console.log(`[Server] Health check: http://localhost:${config.port}/health`);
  });
}

start().catch(err => {
  console.error('[Fatal]', err);
  process.exit(1);
});
