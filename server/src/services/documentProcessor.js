'use strict';
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { upsertVectors } = require('../db/vectorStore');
const config = require('../config');

async function extractPDF(filePath) {
  const pdfParse = require('pdf-parse');
  const buffer = fs.readFileSync(filePath);
  const data = await pdfParse(buffer);
  return { text: data.text, pageCount: data.numpages };
}

async function extractDOCX(filePath) {
  const mammoth = require('mammoth');
  const result = await mammoth.extractRawText({ path: filePath });
  const text = result.value;
  const wordCount = text.split(/\s+/).length;
  return { text, pageCount: Math.max(1, Math.round(wordCount / 350)) };
}

function extractText(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.pdf') return extractPDF(filePath);
  if (ext === '.docx' || ext === '.doc') return extractDOCX(filePath);
  throw new Error(`Unsupported file type: ${ext}`);
}

function splitIntoSections(text) {
  const sections = {};
  let currentTitle = 'PREAMBLE';
  let currentLines = [];

  for (const line of text.split('\n')) {
    const stripped = line.trim();
    const isHeader =
      stripped.length > 0 &&
      stripped.length < 80 &&
      (stripped === stripped.toUpperCase() ||
        (/^[A-Z0-9]/.test(stripped) && stripped.endsWith(':') && stripped.split(' ').length <= 8));

    if (isHeader) {
      if (currentLines.length) sections[currentTitle] = currentLines.join('\n').trim();
      currentTitle = stripped.replace(/:$/, '');
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  if (currentLines.length) sections[currentTitle] = currentLines.join('\n').trim();
  return sections;
}

function chunkText(text, chunkSize, overlap) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const chunk = text.slice(start, start + chunkSize).trim();
    if (chunk) chunks.push(chunk);
    start += chunkSize - overlap;
  }
  return chunks;
}

async function processDocument(workspaceId, filePath) {
  const { text, pageCount } = await extractText(filePath);
  const sections = splitIntoSections(text);

  const chunksToStore = [];
  for (const [sectionTitle, body] of Object.entries(sections)) {
    const rawChunks = chunkText(body, config.maxChunkSize, config.chunkOverlap);
    rawChunks.forEach((chunkText, idx) => {
      chunksToStore.push({
        id: uuidv4(),
        text: chunkText,
        metadata: { workspaceId, section: sectionTitle, chunkIndex: idx },
      });
    });
  }

  await upsertVectors(`rfp_${workspaceId}`, chunksToStore);
  return { pageCount, chunkCount: chunksToStore.length, sections };
}

module.exports = { processDocument };
