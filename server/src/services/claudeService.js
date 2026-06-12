'use strict';
const Anthropic = require('@anthropic-ai/sdk');
const config = require('../config');

let _client = null;
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: config.anthropicApiKey });
  return _client;
}

async function complete({ system, user, maxTokens = 4096, temperature = 0.2 }) {
  const msg = await getClient().messages.create({
    model: config.claudeModel,
    max_tokens: maxTokens,
    temperature,
    system,
    messages: [{ role: 'user', content: user }],
  });
  return msg.content[0].text;
}

async function completeJSON({ system, user, maxTokens = 4096 }) {
  const raw = await complete({
    system: system + '\n\nYou MUST respond with valid JSON only. No markdown fences.',
    user,
    maxTokens,
  });
  const cleaned = raw.trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(cleaned);
}

module.exports = { complete, completeJSON };
