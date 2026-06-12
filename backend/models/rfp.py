from datetime import datetime
from pydantic import BaseModel, Field
from typing import Optional


class ExtractedRequirement(BaseModel):
    id: str
    text: str
    category: str = Field(description="mandatory | evaluation_criterion | submission | question | general")
    weight: Optional[float] = None          # evaluation weight if stated
    section: Optional[str] = None           # source section in the RFP


class ExtractedData(BaseModel):
    workspace_id: str
    submission_deadline: Optional[str] = None
    estimated_budget: Optional[str] = None
    contracting_authority: Optional[str] = None
    project_title: Optional[str] = None
    mandatory_requirements: list[ExtractedRequirement] = []
    evaluation_criteria: list[ExtractedRequirement] = []
    questions: list[ExtractedRequirement] = []
    raw_sections: dict[str, str] = {}      # section_title -> raw text


class CapabilityMatch(BaseModel):
    requirement_id: str
    requirement_text: str
    matched_capabilities: list[dict]        # from ChromaDB hits
    match_score: float                      # 0-1 aggregate
    gap_flag: bool                          # True if no good match found
    gap_note: Optional[str] = None


class ComplianceItem(BaseModel):
    requirement_id: str
    requirement_text: str
    category: str
    status: str = Field(description="pass | fail | partial")
    evidence: Optional[str] = None
    notes: Optional[str] = None


class DraftSection(BaseModel):
    question_id: str
    question_text: str
    draft_response: str
    word_count: int
    supporting_capabilities: list[str]      # capability ids used


class RFPDocument(BaseModel):
    id: str
    workspace_id: str
    filename: str
    file_path: str
    page_count: Optional[int] = None
    chunk_count: int = 0
    uploaded_at: datetime = Field(default_factory=datetime.utcnow)
    extracted_data: Optional[ExtractedData] = None
    capability_matches: list[CapabilityMatch] = []
    compliance_checklist: list[ComplianceItem] = []
    draft_sections: list[DraftSection] = []
