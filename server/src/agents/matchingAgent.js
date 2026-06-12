'use strict';
const { queryVectors } = require('../db/vectorStore');
const { completeJSON } = require('../services/claudeService');
const config = require('../config');

const SYSTEM = `You are a bid compliance expert. Given a requirement from an RFP and retrieved
company capabilities, evaluate whether the company can satisfy it.
Be objective — only claim a match if the evidence is specific and real.`;

const PROMPT = (requirement, capsText) => `Requirement:
"${requirement}"

Company capabilities (most relevant first):
${capsText}

Evaluate and return JSON:
{
  "match_score": 0.0-1.0,
  "gap_flag": true|false,
  "gap_note": "string or null",
  "compliance_status": "pass"|"partial"|"fail",
  "evidence": "string or null"
}`;

async function run(extracted) {
  const allRequirements = [
    ...extracted.mandatoryRequirements,
    ...extracted.evaluationCriteria,
    ...extracted.questions,
  ];

  const matches = [];
  const checklist = [];

  for (const req of allRequirements) {
    const hits = await queryVectors('capability', req.text, config.topKCapabilities);

    if (!hits.length) {
      matches.push({
        requirementId: req.reqId,
        requirementText: req.text,
        matchedCapabilities: [],
        matchScore: 0,
        gapFlag: true,
        gapNote: 'No capabilities found in library for this requirement.',
      });
      checklist.push({
        requirementId: req.reqId,
        requirementText: req.text,
        category: req.category,
        status: 'fail',
        evidence: null,
        notes: 'No matching capability records.',
      });
      continue;
    }

    const capsText = hits
      .map((h, i) => `[${i + 1}] (score=${h.score.toFixed(2)}) ${h.text}`)
      .join('\n');

    const eval_ = await completeJSON({
      system: SYSTEM,
      user: PROMPT(req.text, capsText),
    });

    matches.push({
      requirementId: req.reqId,
      requirementText: req.text,
      matchedCapabilities: hits,
      matchScore: eval_.match_score ?? 0,
      gapFlag: eval_.gap_flag ?? true,
      gapNote: eval_.gap_note ?? null,
    });
    checklist.push({
      requirementId: req.reqId,
      requirementText: req.text,
      category: req.category,
      status: eval_.compliance_status ?? 'fail',
      evidence: eval_.evidence ?? null,
      notes: eval_.gap_note ?? null,
    });
  }

  return { matches, checklist };
}

module.exports = { run };
