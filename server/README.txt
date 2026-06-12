================================================================================
  AI-POWERED BID & PROPOSAL RESPONSE ENGINE — SERVER
  Express.js / Node.js Backend
================================================================================

STACK
  Runtime:   Node.js (CJS modules)
  Framework: Express 5
  Database:  MongoDB + Mongoose
  LLM:       Anthropic Claude API (claude-sonnet-4-6)
  Embeddings: @xenova/transformers (all-MiniLM-L6-v2, downloaded on first use)
  Vector DB: MongoDB-native (cosine similarity computed in JS — no external server)
  File parse: pdf-parse (PDF), mammoth (DOCX)
  Uploads:   multer v2

QUICK START
  cp .env.example .env          # add ANTHROPIC_API_KEY + MONGODB_URI
  npm install
  node seed.js                  # loads 30 historical bids + 10 capabilities
  node src/index.js             # server on :3001

ENV VARS (.env)
  ANTHROPIC_API_KEY   required — Claude API key
  MONGODB_URI         default: mongodb://localhost:27017/bid_engine
  PORT                default: 3001
  UPLOAD_DIR          default: ./uploads
  MAX_CHUNK_SIZE      default: 1500  (chars per chunk)
  CHUNK_OVERLAP       default: 200
  TOP_K_CAPABILITIES  default: 5     (RAG retrieval depth)
  CLAUDE_MODEL        default: claude-sonnet-4-6

--------------------------------------------------------------------------------
ARCHITECTURE
--------------------------------------------------------------------------------

4-AGENT PIPELINE (runs in background after RFP upload):

  [RFP PDF/DOCX]
      |
      v
  DocumentProcessor  -- extract text, split sections, chunk, embed vectors
      |
      v
  ExtractionAgent    -- Claude call -> mandatory requirements, eval criteria, questions
      |
      v
  MatchingAgent      -- RAG over capability library + Claude -> compliance checklist + gaps
      |
      v
  DraftingAgent      -- Claude -> draft response for each vendor question
      |
      v
  ScoringAgent       -- weighted scoring + historical win rate -> GO/CONDITIONAL/NO-GO

SCORING WEIGHTS
  Compliance Coverage      30%
  Capability Match         25%
  Historical Win Rate      20%
  Budget Alignment         15%
  Mandatory Requirements   10%

DECISION THRESHOLDS
  >= 70   ->  GO
  50-69   ->  CONDITIONAL
  < 50    ->  NO-GO

--------------------------------------------------------------------------------
ROUTES
--------------------------------------------------------------------------------

== WORKSPACES ==

POST /workspaces
  Body:   { name, department, sector, rfpType, bidManager?, deadline? }
  Output: Workspace document { _id, workspaceId, name, sector, rfpType, status, createdAt }
  Notes:  Creates isolation context for one RFP. workspaceId is the UUID used in all
          downstream routes.

GET /workspaces
  Query:  ?status=draft|processing|complete&limit=50
  Output: Array of Workspace documents (most recent first)

GET /workspaces/:id
  Output: Single Workspace document with current status

PATCH /workspaces/:id
  Body:   Any subset of workspace fields to update
  Output: Updated Workspace document

DELETE /workspaces/:id
  Output: 204 -- also deletes vector embeddings for this workspace


== RFP DOCUMENT ==

POST /workspaces/:workspaceId/rfp/upload
  Body:   multipart/form-data  field: "rfp"  (PDF or DOCX, max 25MB)
  Output: { message: "Processing started", workspaceId }
  Notes:  Fires the 4-agent pipeline in the background. Poll workspace status for
          progress (processing -> complete). Real-time status in Workspace.status.

GET /workspaces/:workspaceId/rfp/document
  Output: Full RFPDocument {
    workspaceId, filename, pageCount, chunkCount,
    extractedData: { projectTitle, contractingAuthority, submissionDeadline,
                     estimatedBudget, mandatoryRequirements[], evaluationCriteria[],
                     questions[], risks[], deadlines[] },
    capabilityMatches[], complianceChecklist[], draftSections[]
  }

GET /workspaces/:workspaceId/rfp/compliance
  Output: complianceChecklist[] -- per-requirement compliance objects:
    { requirementText, category, section, status (pass|partial|fail),
      evidence, gapNote, gapFlag }

GET /workspaces/:workspaceId/rfp/matches
  Output: capabilityMatches[] -- per-requirement RAG results:
    { requirementText, matchedCapabilities[], matchScore, gapFlag, gapNote }

GET /workspaces/:workspaceId/rfp/draft
  Output: draftSections[] -- per-question draft responses:
    { questionId, questionText, draftResponse, usedCapabilities[], wordCount }

PATCH /workspaces/:workspaceId/rfp/draft/:questionId
  Body:   { draftResponse }
  Output: Updated DraftSection
  Notes:  Bid manager can edit individual draft sections.


== REPORTS ==

GET /reports
  Query:  ?limit=20
  Output: Array of recent reports joined with workspace info:
    [{ workspaceId, overallScore, winProbability, decision,
       complianceCoverage, capabilityGapCount, createdAt,
       workspace: { name, sector, rfpType, status } }]

GET /reports/:workspaceId
  Output: Full Report document:
    { workspaceId, overallScore, winProbability, decision, decisionRationale,
      criteriaScores[]: { criterion, score, weight, notes },
      riskFlags[], strengths[], complianceCoverage, capabilityGapCount, createdAt }

GET /reports/:workspaceId/dashboard
  Notes:  SINGLE CALL for dashboard. Aggregates everything the frontend needs.
  Output: {
    workspace,
    extractedMeta: {
      projectTitle, contractingAuthority, submissionDeadline, estimatedBudget,
      mandatoryRequirementCount, evaluationCriteriaCount, questionCount,
      pageCount, chunkCount
    },
    complianceStats: {
      total, pass, partial, fail,
      mandatoryTotal, mandatoryPass, mandatoryFail
    },
    matchStats: {
      total, gapCount, strongMatchCount, avgMatchScore,
      topGaps[]: { text, note }
    },
    draftStats: { total, totalWordCount, avgWordCount },
    report: { overallScore, winProbability, decision, decisionRationale,
              criteriaScores[], riskFlags[], strengths[] },
    sectorInsights: {
      totalBids, winCount, lossCount, winRate, avgWinScore,
      avgWinCompliancePct, avgWinGaps,
      recentBids[]: { name, bidStatus, score, budget, submissionDate }
    }
  }

GET /reports/:workspaceId/full
  Output: { workspace, rfpDocument (all fields), report }


== HISTORICAL BIDS ==

POST /historical-bids
  Body (required): { name, department, sector, budget, bidStatus (success|failure) }
  Body (optional): { budgetValue (number, PKR millions), score, responseTimeHrs,
                     compliancePct, docPages, gapsFound, bidManager,
                     submissionDate, notes }
  Output: HistoricalBid document with auto-generated bidId (BID-XXXX)

POST /historical-bids/bulk
  Body:   Array of bid objects (same fields as above)
  Output: { inserted: N }
  Notes:  ordered:false -- partial inserts on duplicate bidId

GET /historical-bids
  Query:  ?sector=&bidStatus=success|failure&bidManager=&name=&department=&limit=50
  Output: Array of HistoricalBid documents (most recent first)
  Notes:  All string filters are case-insensitive regex.

GET /historical-bids/stats
  Output: Aggregated win/loss per sector:
    [{ sector, bidStatus, count, avgScore, avgCompliancePct,
       avgGapsFound, avgResponseTimeHrs }]

GET /historical-bids/analytics
  Notes:  RICH dashboard endpoint for the historical bids section.
  Output: {
    overall: { totalBids, wins, losses, winRate (%), avgWinScore,
               avgWinCompliance, avgWinGaps },
    sectors[]: { sector, totalBids, wins, losses, winRate, avgWinScore },
    managers[]: { manager, totalBids, wins, losses, winRate, avgWinScore },
    budgetBrackets[]: { _id: { bracket, status }, count, avgScore },
    recentBids[]:  { bidId, name, department, sector, budget, bidStatus,
                     score, compliancePct, gapsFound, bidManager, submissionDate }
  }

GET /historical-bids/:id
  Output: Single HistoricalBid by MongoDB _id

PUT /historical-bids/:id
  Body:   Any subset of fields to update
  Output: Updated HistoricalBid

DELETE /historical-bids/:id
  Output: 204


== CAPABILITIES ==

POST /capabilities
  Body:   { title, description, sector[], tags[], certifications[],
            referenceProjects[], yearsExperience, teamSize, contractValuePKR }
  Output: Capability document
  Notes:  Automatically embeds and stores the capability in the vector store for RAG.

POST /capabilities/bulk
  Body:   Array of capability objects
  Output: { inserted: N }

GET /capabilities
  Query:  ?sector=&tag=&limit=50
  Output: Array of Capability documents

GET /capabilities/:id
  Output: Single Capability document

PUT /capabilities/:id
  Body:   Fields to update
  Output: Updated Capability -- automatically re-embeds in vector store

DELETE /capabilities/:id
  Output: 204


== HEALTH ==

GET /health
  Output: { status: "ok", uptime, timestamp }


--------------------------------------------------------------------------------
DATA MODELS
--------------------------------------------------------------------------------

HistoricalBid
  bidId           String   unique, auto BID-XXXX
  name            String   required -- client / organisation name
  department      String   required
  sector          String   required -- used for scoring lookup
  budget          String   required -- e.g. "PKR 312M"
  budgetValue     Number   PKR millions (numeric for bracket analysis)
  bidStatus       String   "success" | "failure"
  score           Number   0-100
  responseTimeHrs Number
  compliancePct   Number   0-100
  docPages        Number
  gapsFound       Number
  bidManager      String
  submissionDate  Date
  notes           String

Capability
  title, description, sector[], tags[], certifications[],
  referenceProjects[], yearsExperience, teamSize, contractValuePKR

Workspace
  workspaceId  UUID (also _id)
  name, sector, rfpType, bidManager, deadline
  status       "draft" | "processing" | "complete" | "error"
  error        String (if status=error)

RFPDocument
  workspaceId, filename, pageCount, chunkCount
  extractedData    { projectTitle, contractingAuthority, submissionDeadline,
                     estimatedBudget, mandatoryRequirements[], evaluationCriteria[],
                     questions[], risks[], deadlines[] }
  capabilityMatches[]
  complianceChecklist[]
  draftSections[]

Report
  workspaceId, overallScore, winProbability, decision, decisionRationale
  criteriaScores[]  { criterion, score, weight, notes }
  riskFlags[], strengths[]
  complianceCoverage, capabilityGapCount

Embedding (vector store)
  refId, namespace, text, vector: [Number], metadata


--------------------------------------------------------------------------------
KEY SOURCE FILES
--------------------------------------------------------------------------------

src/index.js                  Entry point, route mounting
src/config.js                 All config & env vars
src/asyncHandler.js           Express 4 async error wrapper
src/db/mongodb.js             Mongoose connect
src/db/vectorStore.js         Embed, upsert, query, cosine sim
src/models/                   Mongoose schemas (5 models)
src/agents/                   4 pipeline agents
  extractionAgent.js          Claude -> structured RFP data
  matchingAgent.js            RAG + Claude -> compliance checklist
  draftingAgent.js            Claude -> bid response drafts
  scoringAgent.js             Weighted score + GO/NO-GO
src/services/
  documentProcessor.js        PDF/DOCX parse -> chunks -> embeddings
  claudeService.js            Thin Claude API wrapper
src/routes/                   Express routers (5 files)
seed.js                       Seeds 30 historical bids + 10 capabilities
test-pipeline.js              Full pipeline test (no external DB needed)

--------------------------------------------------------------------------------
FUNCTIONS
--------------------------------------------------------------------------------

documentProcessor.processDocument(workspaceId, filePath)
  Args:    workspaceId (string), filePath (absolute path to PDF/DOCX)
  Output:  { pageCount, chunkCount, sections: { title: text } }
  Effect:  Persists RFPDocument, stores embeddings in vector store

documentProcessor.chunkText(text, chunkSize, overlap)
  Args:    text (string), chunkSize (int, default 1500), overlap (int, default 200)
  Output:  string[]

documentProcessor.splitIntoSections(text)
  Args:    text (string)
  Output:  { sectionTitle: sectionText, ... }
  Notes:   Treats ALL-CAPS lines or short colon-ending lines as section headers

extractionAgent.run(workspaceId, sections)
  Args:    workspaceId (string), sections (object from splitIntoSections)
  Output:  { projectTitle, contractingAuthority, submissionDeadline, estimatedBudget,
             mandatoryRequirements[], evaluationCriteria[], questions[], risks[], deadlines[] }

matchingAgent.run(extracted)
  Args:    extracted (output of extractionAgent.run)
  Output:  { matches[], checklist[] }
  Notes:   For each requirement, queries RAG then calls Claude for compliance assessment

draftingAgent.run(extracted)
  Args:    extracted (output of extractionAgent.run)
  Output:  DraftSection[] { questionId, questionText, draftResponse, usedCapabilities[], wordCount }

scoringAgent.run({ workspaceId, extracted, matches, checklist, sector })
  Args:    All outputs from prior agents + sector string
  Output:  { overallScore, winProbability, decision, decisionRationale,
             criteriaScores[], riskFlags[], strengths[], complianceCoverage, capabilityGapCount }

vectorStore.embed(texts)
  Args:    string[]
  Output:  float[][] (embedding vectors)
  Notes:   Lazy-loads @xenova/transformers on first call, downloads model ~25MB

vectorStore.upsertVectors(namespace, records)
  Args:    namespace (string), records [{ refId, text, vector, metadata }]
  Effect:  Bulk upsert into MongoDB Embedding collection

vectorStore.queryVectors(namespace, queryText, topK)
  Args:    namespace (string), queryText (string), topK (int)
  Output:  [{ refId, text, metadata, score }] sorted by cosine similarity

vectorStore.deleteCollection(namespace)
  Args:    namespace (string)
  Effect:  Removes all embeddings for this namespace

claudeService.complete({ system, user, maxTokens, temperature })
  Args:    system prompt, user message, token limit, temperature
  Output:  string (Claude response text)

claudeService.completeJSON({ system, user, maxTokens })
  Args:    system prompt, user message, token limit
  Output:  Parsed JavaScript object (strips markdown fences before parsing)


--------------------------------------------------------------------------------
TEST
--------------------------------------------------------------------------------

  node test-pipeline.js

  Runs all 5 pipeline stages against the NLC-HQ-IT-2026-089A RFP PDF.
  Stage 1 (document processor) uses the real PDF -- no API keys required.
  Stages 2-5 use realistic mocked Claude responses derived from the actual RFP.
  Output: test-results.pdf (styled multi-page PDF with all stage outputs).

  Last run result: PASS
  Score: 75.1/100  |  Decision: CONDITIONAL  |  Win Probability: 75.1%

================================================================================
