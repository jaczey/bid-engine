'use strict';
const { queryVectors } = require('../db/vectorStore');
const { complete } = require('../services/claudeService');
const config = require('../config');

const SYSTEM = `You are an expert proposal writer with 15 years of experience winning
government and enterprise tenders. Write clear, professional, evidenced responses that
directly address the question asked. Use first-person plural ("we", "our team"). Keep
responses between 200-500 words. Never fabricate facts — only use the provided evidence.`;

const PROMPT = (question, evidence) => `RFP Question / Section:
"${question}"

Company Capability Evidence:
${evidence}

Write a compelling, specific proposal response. End with a short confidence statement.`;

async function run(extracted) {
  const questions = [...extracted.questions];

  // Treat long evaluation criteria as questions worth drafting
  for (const crit of extracted.evaluationCriteria) {
    if (crit.text.includes('?') || crit.text.length > 60) {
      questions.push(crit);
    }
  }

  const drafts = [];
  for (const question of questions) {
    const hits = await queryVectors('capability', question.text, config.topKCapabilities);
    const evidenceText = hits.length
      ? hits.map(h => `- ${h.text}`).join('\n')
      : 'No direct evidence available — describe general approach based on best practices.';

    const draftResponse = await complete({
      system: SYSTEM,
      user: PROMPT(question.text, evidenceText),
      maxTokens: 1024,
      temperature: 0.4,
    });

    drafts.push({
      questionId: question.reqId,
      questionText: question.text,
      draftResponse: draftResponse.trim(),
      wordCount: draftResponse.trim().split(/\s+/).length,
      supportingCapabilities: hits.map(h => h.id),
    });
  }

  return drafts;
}

module.exports = { run };
