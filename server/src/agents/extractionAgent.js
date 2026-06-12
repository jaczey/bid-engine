'use strict';
const { v4: uuidv4 } = require('uuid');
const { completeJSON } = require('../services/claudeService');

const SYSTEM = `You are a specialist bid analyst. Parse RFP/RFQ/Tender text and extract
structured information. Be precise. Return null or [] when a field is not found.
Never invent information not present in the source text.`;

const PROMPT = (sectionsText) => `Analyse the following RFP document sections and extract:

1. project_title         — string or null
2. contracting_authority — string or null
3. submission_deadline   — string (ISO date or human-readable) or null
4. estimated_budget      — string preserving currency/units, or null
5. mandatory_requirements — list of { text, section, category: "mandatory" }
6. evaluation_criteria    — list of { text, section, category: "evaluation_criterion", weight: float_or_null }
7. questions              — list of { text, section, category: "question" }

RFP SECTIONS:
${sectionsText}

Return a single JSON object with exactly these keys.`;

async function run(workspaceId, sections) {
  const sectionsText = Object.entries(sections)
    .map(([title, body]) => `=== ${title} ===\n${body}`)
    .join('\n\n');

  const raw = await completeJSON({
    system: SYSTEM,
    user: PROMPT(sectionsText),
    maxTokens: 8192,
  });

  const makeReqs = (items = [], defaultCategory) =>
    items.map(item => ({
      reqId: uuidv4(),
      text: item.text || '',
      category: item.category || defaultCategory,
      weight: item.weight ?? null,
      section: item.section ?? null,
    }));

  return {
    workspaceId,
    projectTitle: raw.project_title ?? null,
    contractingAuthority: raw.contracting_authority ?? null,
    submissionDeadline: raw.submission_deadline ?? null,
    estimatedBudget: raw.estimated_budget ?? null,
    mandatoryRequirements: makeReqs(raw.mandatory_requirements, 'mandatory'),
    evaluationCriteria: makeReqs(raw.evaluation_criteria, 'evaluation_criterion'),
    questions: makeReqs(raw.questions, 'question'),
    rawSections: sections,
  };
}

module.exports = { run };
