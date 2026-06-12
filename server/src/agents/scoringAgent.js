'use strict';
const HistoricalBid = require('../models/HistoricalBid');
const { completeJSON } = require('../services/claudeService');

const SYSTEM = `You are a bid strategy expert. Assess win probability and key risks/strengths
given the scoring data. Be concise and realistic.`;

const SYNTHESIS_PROMPT = (data) => `Bid Scoring Summary:
- Sector: ${data.sector}
- Compliance coverage: ${data.compliancePct.toFixed(0)}%
- Capability gaps: ${data.gapCount}
- Avg capability match: ${data.avgMatch.toFixed(2)}
- Historical win rate (same sector): ${(data.historicalWinRate * 100).toFixed(0)}%
- Budget alignment score: ${data.budgetScore.toFixed(0)}/100
- Mandatory requirements passed: ${data.mandatoryPass}/${data.mandatoryTotal}

Return JSON:
{
  "decision_rationale": "2-3 sentence justification",
  "risk_flags": ["up to 5 specific risks"],
  "strengths": ["up to 5 specific strengths"]
}`;

async function getHistoricalStats(sector) {
  const bids = await HistoricalBid.find({
    sector: { $regex: sector, $options: 'i' },
  }).lean();
  if (!bids.length) return { winRate: 0.5, count: 0 };
  const wins = bids.filter(b => b.bidStatus === 'success').length;
  return { winRate: wins / bids.length, count: bids.length };
}

function complianceStats(checklist) {
  const mandatory = checklist.filter(c => c.category === 'mandatory');
  const mandatoryTotal = mandatory.length;
  const mandatoryPass = mandatory.filter(c => c.status === 'pass').length;
  const total = checklist.length;
  const passed = checklist.filter(c => ['pass', 'partial'].includes(c.status)).length;
  const coverage = total > 0 ? (passed / total) * 100 : 0;
  return { coverage, mandatoryPass, mandatoryTotal };
}

function capabilityStats(matches) {
  const scores = matches.map(m => m.matchScore);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const gaps = matches.filter(m => m.gapFlag).length;
  return { avg, gaps };
}

function budgetAlignmentScore(estimatedBudget) {
  if (!estimatedBudget) return 50;
  const nums = (estimatedBudget.match(/[\d,]+/g) || []).map(n => parseFloat(n.replace(/,/g, '')));
  for (const val of nums) {
    if (val >= 100) return 70;   // PKR 100M+ = large contract
    if (val >= 10) return 60;
  }
  return 50;
}

async function run({ workspaceId, extracted, matches, checklist, sector }) {
  const { winRate, count: similarCount } = await getHistoricalStats(sector);
  const { coverage, mandatoryPass, mandatoryTotal } = complianceStats(checklist);
  const { avg: avgMatch, gaps: gapCount } = capabilityStats(matches);
  const budgetScore = budgetAlignmentScore(extracted.estimatedBudget);

  const criteria = [
    { criterion: 'Compliance Coverage',      score: coverage,           weight: 0.30, notes: `${mandatoryPass}/${mandatoryTotal} mandatory requirements met` },
    { criterion: 'Capability Match',          score: avgMatch * 100,     weight: 0.25, notes: `${gapCount} capability gaps` },
    { criterion: 'Historical Win Rate',       score: winRate * 100,      weight: 0.20, notes: `Based on ${similarCount} similar bids` },
    { criterion: 'Budget Alignment',          score: budgetScore,        weight: 0.15, notes: `Budget: ${extracted.estimatedBudget || 'not stated'}` },
    { criterion: 'Mandatory Requirements',    score: (mandatoryPass / Math.max(mandatoryTotal, 1)) * 100, weight: 0.10, notes: 'Hard pass/fail criteria' },
  ];

  const overallScore = criteria.reduce((sum, c) => sum + c.score * c.weight, 0);
  const winProbability = overallScore / 100;
  const decision = overallScore >= 70 ? 'GO' : overallScore >= 50 ? 'CONDITIONAL' : 'NO-GO';

  const synthesis = await completeJSON({
    system: SYSTEM,
    user: SYNTHESIS_PROMPT({
      sector, compliancePct: coverage, gapCount, avgMatch,
      historicalWinRate: winRate, budgetScore, mandatoryPass, mandatoryTotal,
    }),
  });

  return {
    workspaceId,
    overallScore: Math.round(overallScore * 100) / 100,
    winProbability: Math.round(winProbability * 10000) / 10000,
    decision,
    decisionRationale: synthesis.decision_rationale || '',
    criteriaScores: criteria,
    complianceCoverage: Math.round(coverage * 100) / 100,
    capabilityGapCount: gapCount,
    similarBidsCount: similarCount,
    historicalWinRate: Math.round(winRate * 10000) / 10000,
    riskFlags: synthesis.risk_flags || [],
    strengths: synthesis.strengths || [],
  };
}

module.exports = { run };
