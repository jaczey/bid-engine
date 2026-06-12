"""
Matching Agent
For every extracted requirement it:
  1. Queries ChromaDB capability library for semantically similar records (RAG)
  2. Asks Claude to evaluate relevance and flag gaps
Returns CapabilityMatch objects.
"""
from database.vector_store import query_capabilities
from services.claude_service import complete_json
from models.rfp import ExtractedData, CapabilityMatch, ComplianceItem
from config import get_settings

SYSTEM_PROMPT = """You are a bid compliance expert. Given a requirement from an RFP and a list
of company capability records, evaluate whether the company can satisfy the requirement.
Be objective and conservative — only claim a match if the evidence is real and specific."""

MATCH_PROMPT = """Requirement:
"{requirement}"

Company capabilities retrieved (most relevant first):
{capabilities}

Evaluate:
1. match_score: float 0.0–1.0 (0 = no match, 1 = perfect match)
2. gap_flag: true if match_score < 0.5
3. gap_note: short explanation if gap_flag is true, else null
4. compliance_status: "pass" | "partial" | "fail"
5. evidence: one sentence describing the best matching capability (or null)

Return JSON with exactly these keys."""


async def _evaluate_match(
    requirement_text: str,
    capability_hits: list[dict],
) -> dict:
    caps_text = "\n".join(
        f"[{i+1}] (score={h['score']:.2f}) {h['text']}"
        for i, h in enumerate(capability_hits)
    )
    return await complete_json(
        system=SYSTEM_PROMPT,
        user=MATCH_PROMPT.format(requirement=requirement_text, capabilities=caps_text),
    )


async def run(extracted: ExtractedData) -> tuple[list[CapabilityMatch], list[ComplianceItem]]:
    settings = get_settings()
    all_requirements = (
        extracted.mandatory_requirements
        + extracted.evaluation_criteria
        + extracted.questions
    )

    matches: list[CapabilityMatch] = []
    checklist: list[ComplianceItem] = []

    for req in all_requirements:
        hits = query_capabilities(req.text, top_k=settings.top_k_capabilities)

        if not hits:
            match = CapabilityMatch(
                requirement_id=req.id,
                requirement_text=req.text,
                matched_capabilities=[],
                match_score=0.0,
                gap_flag=True,
                gap_note="No capabilities found in library for this requirement.",
            )
            item = ComplianceItem(
                requirement_id=req.id,
                requirement_text=req.text,
                category=req.category,
                status="fail",
                notes="No matching capability records.",
            )
        else:
            eval_result = await _evaluate_match(req.text, hits)
            match = CapabilityMatch(
                requirement_id=req.id,
                requirement_text=req.text,
                matched_capabilities=hits,
                match_score=float(eval_result.get("match_score", 0)),
                gap_flag=bool(eval_result.get("gap_flag", True)),
                gap_note=eval_result.get("gap_note"),
            )
            item = ComplianceItem(
                requirement_id=req.id,
                requirement_text=req.text,
                category=req.category,
                status=eval_result.get("compliance_status", "fail"),
                evidence=eval_result.get("evidence"),
                notes=match.gap_note,
            )

        matches.append(match)
        checklist.append(item)

    return matches, checklist
