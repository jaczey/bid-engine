"""
Extraction Agent
Reads the full RFP text (via ChromaDB chunks) and extracts structured data:
  - Mandatory requirements
  - Evaluation criteria + weights
  - Submission deadline, budget
  - Questions / answer sections
"""
import uuid
from database.vector_store import query_rfp_chunks
from services.claude_service import complete_json
from models.rfp import ExtractedData, ExtractedRequirement

SYSTEM_PROMPT = """You are a specialist bid analyst. Your job is to parse RFP/RFQ/Tender text
and extract structured information. Be precise and comprehensive. If a field is not found,
return null or an empty list. Never invent information not present in the source text."""

EXTRACTION_PROMPT = """Analyse the following RFP document sections and extract:

1. project_title - string or null
2. contracting_authority - string or null
3. submission_deadline - ISO date string or human-readable string, or null
4. estimated_budget - string (preserve currency/units), or null
5. mandatory_requirements - list of objects:
   {{"text": "...", "section": "...", "category": "mandatory"}}
6. evaluation_criteria - list of objects:
   {{"text": "...", "section": "...", "category": "evaluation_criterion", "weight": float_or_null}}
7. questions - list of objects:
   {{"text": "...", "section": "...", "category": "question"}}

RFP SECTIONS:
{sections}

Return a single JSON object with exactly these keys."""


async def run(workspace_id: str, sections: dict[str, str]) -> ExtractedData:
    # For very large documents send the most information-dense sections only
    # (the agent is not bounded by chunk size here — sections are full text)
    sections_text = "\n\n".join(
        f"=== {title} ===\n{body}" for title, body in sections.items()
    )

    raw = await complete_json(
        system=SYSTEM_PROMPT,
        user=EXTRACTION_PROMPT.format(sections=sections_text),
        max_tokens=8192,
    )

    def _reqs(items: list, default_category: str) -> list[ExtractedRequirement]:
        out = []
        for item in (items or []):
            out.append(ExtractedRequirement(
                id=str(uuid.uuid4()),
                text=item.get("text", ""),
                category=item.get("category", default_category),
                weight=item.get("weight"),
                section=item.get("section"),
            ))
        return out

    return ExtractedData(
        workspace_id=workspace_id,
        project_title=raw.get("project_title"),
        contracting_authority=raw.get("contracting_authority"),
        submission_deadline=raw.get("submission_deadline"),
        estimated_budget=raw.get("estimated_budget"),
        mandatory_requirements=_reqs(raw.get("mandatory_requirements", []), "mandatory"),
        evaluation_criteria=_reqs(raw.get("evaluation_criteria", []), "evaluation_criterion"),
        questions=_reqs(raw.get("questions", []), "question"),
        raw_sections=sections,
    )
