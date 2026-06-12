"""
Drafting Agent
For each question/section in the RFP it:
  1. Pulls the most relevant capability evidence via RAG
  2. Asks Claude to write a professional, compliant proposal response
"""
from database.vector_store import query_capabilities
from services.claude_service import complete
from models.rfp import ExtractedData, DraftSection
from config import get_settings

SYSTEM_PROMPT = """You are an expert proposal writer with 15 years of experience winning
government and enterprise tenders. Write clear, professional, and evidenced responses that
directly address the question asked. Use first-person plural ("we", "our team"). Structure
responses with short paragraphs. Never fabricate facts — only use the capability evidence
provided. Keep responses between 200–500 words unless instructed otherwise."""

DRAFT_PROMPT = """RFP Question / Section:
"{question}"

Relevant Company Capability Evidence:
{evidence}

Write a compelling proposal response for this question. Be specific and reference the
evidence above. End with a short confidence statement."""


async def run(extracted: ExtractedData) -> list[DraftSection]:
    settings = get_settings()
    drafts: list[DraftSection] = []

    questions = extracted.questions or []
    # Also draft responses for evaluation criteria that read as questions
    for crit in extracted.evaluation_criteria:
        if "?" in crit.text or len(crit.text) > 60:
            questions.append(crit)

    for question in questions:
        hits = query_capabilities(question.text, top_k=settings.top_k_capabilities)
        evidence_text = "\n".join(
            f"- {h['text']}" for h in hits
        ) if hits else "No direct evidence available — describe general approach."

        capability_ids = [h["id"] for h in hits]

        draft_text = await complete(
            system=SYSTEM_PROMPT,
            user=DRAFT_PROMPT.format(
                question=question.text,
                evidence=evidence_text,
            ),
            max_tokens=1024,
            temperature=0.4,
        )

        drafts.append(DraftSection(
            question_id=question.id,
            question_text=question.text,
            draft_response=draft_text.strip(),
            word_count=len(draft_text.split()),
            supporting_capabilities=capability_ids,
        ))

    return drafts
