'use strict';
const express = require('express');
const router = express.Router();
const asyncHandler = require('../asyncHandler');
const HistoricalBid = require('../models/HistoricalBid');

// POST /historical-bids — save a single historical bid
router.post('/', asyncHandler(async (req, res) => {
  const { name, department, sector, budget, bidStatus } = req.body;
  if (!name || !department || !sector || !budget || !bidStatus) {
    return res.status(400).json({
      error: 'Required fields: name, department, sector, budget, bidStatus (success|failure)',
    });
  }
  if (!['success', 'failure'].includes(bidStatus)) {
    return res.status(400).json({ error: 'bidStatus must be "success" or "failure"' });
  }
  const bid = await HistoricalBid.create(req.body);
  res.status(201).json(bid);
}));

// POST /historical-bids/bulk — import many at once
router.post('/bulk', asyncHandler(async (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Body must be an array' });
  const bids = await HistoricalBid.insertMany(req.body, { ordered: false });
  res.status(201).json({ inserted: bids.length });
}));

// GET /historical-bids/stats — win/loss breakdown by sector (dashboard aggregation)
router.get('/stats', asyncHandler(async (req, res) => {
  const stats = await HistoricalBid.aggregate([
    {
      $group: {
        _id: { sector: '$sector', bidStatus: '$bidStatus' },
        count: { $sum: 1 },
        avgScore: { $avg: '$score' },
        avgCompliancePct: { $avg: '$compliancePct' },
        avgGapsFound: { $avg: '$gapsFound' },
        avgResponseTimeHrs: { $avg: '$responseTimeHrs' },
      },
    },
    { $sort: { '_id.sector': 1 } },
    {
      $project: {
        _id: 0,
        sector: '$_id.sector',
        bidStatus: '$_id.bidStatus',
        count: 1,
        avgScore: { $round: ['$avgScore', 1] },
        avgCompliancePct: { $round: ['$avgCompliancePct', 1] },
        avgGapsFound: { $round: ['$avgGapsFound', 1] },
        avgResponseTimeHrs: { $round: ['$avgResponseTimeHrs', 0] },
      },
    },
  ]);
  res.json(stats);
}));

// GET /historical-bids/analytics — full dashboard analytics
router.get('/analytics', asyncHandler(async (req, res) => {
  const [overallStats, managerStats, sectorWinRates, budgetBrackets, recent] = await Promise.all([
    // Overall win rate
    HistoricalBid.aggregate([
      { $group: {
        _id: '$bidStatus',
        count: { $sum: 1 },
        avgScore: { $avg: '$score' },
        avgCompliancePct: { $avg: '$compliancePct' },
        avgGapsFound: { $avg: '$gapsFound' },
      }},
    ]),

    // Win rate per bid manager
    HistoricalBid.aggregate([
      { $match: { bidManager: { $exists: true, $ne: null } } },
      { $group: {
        _id: { manager: '$bidManager', status: '$bidStatus' },
        count: { $sum: 1 },
        avgScore: { $avg: '$score' },
      }},
      { $group: {
        _id: '$_id.manager',
        statuses: { $push: { status: '$_id.status', count: '$count', avgScore: '$avgScore' } },
        totalBids: { $sum: '$count' },
      }},
      { $sort: { totalBids: -1 } },
      { $limit: 10 },
    ]),

    // Win rate per sector
    HistoricalBid.aggregate([
      { $group: {
        _id: { sector: '$sector', status: '$bidStatus' },
        count: { $sum: 1 },
        avgScore: { $avg: '$score' },
        avgBudgetValue: { $avg: '$budgetValue' },
      }},
      { $group: {
        _id: '$_id.sector',
        statuses: { $push: { status: '$_id.status', count: '$count', avgScore: '$avgScore', avgBudgetValue: '$avgBudgetValue' } },
        totalBids: { $sum: '$count' },
      }},
      { $sort: { totalBids: -1 } },
    ]),

    // Budget bracket analysis
    HistoricalBid.aggregate([
      { $match: { budgetValue: { $exists: true, $gt: 0 } } },
      { $addFields: {
        budgetBracket: {
          $switch: {
            branches: [
              { case: { $lt: ['$budgetValue', 50] }, then: 'Under PKR 50M' },
              { case: { $lt: ['$budgetValue', 200] }, then: 'PKR 50M-200M' },
              { case: { $lt: ['$budgetValue', 400] }, then: 'PKR 200M-400M' },
            ],
            default: 'PKR 400M+',
          },
        },
      }},
      { $group: {
        _id: { bracket: '$budgetBracket', status: '$bidStatus' },
        count: { $sum: 1 },
        avgScore: { $avg: '$score' },
      }},
      { $sort: { '_id.bracket': 1 } },
    ]),

    // 10 most recent bids
    HistoricalBid.find({})
      .sort({ submissionDate: -1 })
      .limit(10)
      .select('bidId name department sector budget bidStatus score compliancePct gapsFound bidManager submissionDate')
      .lean(),
  ]);

  // Reshape manager stats for easy consumption
  const managers = managerStats.map(m => {
    const wins = m.statuses.find(s => s.status === 'success') || { count: 0, avgScore: 0 };
    const losses = m.statuses.find(s => s.status === 'failure') || { count: 0, avgScore: 0 };
    return {
      manager: m._id,
      totalBids: m.totalBids,
      wins: wins.count,
      losses: losses.count,
      winRate: Math.round((wins.count / m.totalBids) * 100),
      avgWinScore: Math.round(wins.avgScore || 0),
    };
  });

  // Reshape sector stats
  const sectors = sectorWinRates.map(s => {
    const wins = s.statuses.find(st => st.status === 'success') || { count: 0, avgScore: 0 };
    const losses = s.statuses.find(st => st.status === 'failure') || { count: 0, avgScore: 0 };
    return {
      sector: s._id,
      totalBids: s.totalBids,
      wins: wins.count,
      losses: losses.count,
      winRate: Math.round((wins.count / s.totalBids) * 100),
      avgWinScore: Math.round(wins.avgScore || 0),
    };
  });

  const overall = {
    totalBids: overallStats.reduce((s, r) => s + r.count, 0),
    wins: (overallStats.find(r => r._id === 'success') || { count: 0 }).count,
    losses: (overallStats.find(r => r._id === 'failure') || { count: 0 }).count,
    avgWinScore: Math.round((overallStats.find(r => r._id === 'success') || { avgScore: 0 }).avgScore || 0),
    avgWinCompliance: Math.round((overallStats.find(r => r._id === 'success') || { avgCompliancePct: 0 }).avgCompliancePct || 0),
    avgWinGaps: Math.round(((overallStats.find(r => r._id === 'success') || { avgGapsFound: 0 }).avgGapsFound || 0) * 10) / 10,
  };
  overall.winRate = overall.totalBids ? Math.round((overall.wins / overall.totalBids) * 100) : 0;

  res.json({ overall, sectors, managers, budgetBrackets, recentBids: recent });
}));

// GET /historical-bids — list with filters
router.get('/', asyncHandler(async (req, res) => {
  const query = {};
  if (req.query.sector) query.sector = { $regex: req.query.sector, $options: 'i' };
  if (req.query.bidStatus) query.bidStatus = req.query.bidStatus;
  if (req.query.bidManager) query.bidManager = { $regex: req.query.bidManager, $options: 'i' };
  if (req.query.name) query.name = { $regex: req.query.name, $options: 'i' };
  if (req.query.department) query.department = { $regex: req.query.department, $options: 'i' };
  const limit = parseInt(req.query.limit || '50', 10);
  const bids = await HistoricalBid.find(query).sort({ submissionDate: -1 }).limit(limit);
  res.json(bids);
}));

// GET /historical-bids/:id
router.get('/:id', asyncHandler(async (req, res) => {
  const bid = await HistoricalBid.findById(req.params.id);
  if (!bid) return res.status(404).json({ error: 'Bid not found' });
  res.json(bid);
}));

// PUT /historical-bids/:id
router.put('/:id', asyncHandler(async (req, res) => {
  if (req.body.bidStatus && !['success', 'failure'].includes(req.body.bidStatus)) {
    return res.status(400).json({ error: 'bidStatus must be "success" or "failure"' });
  }
  const bid = await HistoricalBid.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!bid) return res.status(404).json({ error: 'Bid not found' });
  res.json(bid);
}));

// DELETE /historical-bids/:id
router.delete('/:id', asyncHandler(async (req, res) => {
  const bid = await HistoricalBid.findByIdAndDelete(req.params.id);
  if (!bid) return res.status(404).json({ error: 'Bid not found' });
  res.status(204).send();
}));

module.exports = router;
