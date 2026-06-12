from datetime import datetime
from enum import Enum
from pydantic import BaseModel, Field
from typing import Optional


class GoNoGoDecision(str, Enum):
    GO = "GO"
    NO_GO = "NO-GO"
    CONDITIONAL = "CONDITIONAL"


class BidScoreCriteria(BaseModel):
    criterion: str
    score: float = Field(ge=0, le=100)
    weight: float = Field(ge=0, le=1)
    notes: str = ""


class WinProbabilityReport(BaseModel):
    workspace_id: str
    overall_score: float = Field(ge=0, le=100)
    win_probability: float = Field(ge=0, le=1)
    decision: GoNoGoDecision
    decision_rationale: str
    criteria_scores: list[BidScoreCriteria]
    compliance_coverage: float           # % requirements covered
    capability_gap_count: int
    similar_bids_count: int              # historical bids used for comparison
    historical_win_rate: float           # win rate in similar domain
    risk_flags: list[str]
    strengths: list[str]
    created_at: datetime = Field(default_factory=datetime.utcnow)


class HistoricalBid(BaseModel):
    id: str
    sector: str
    client_type: str
    contract_value: Optional[float] = None
    outcome: str = Field(description="win | loss")
    evaluation_score: Optional[float] = None
    bid_team_size: Optional[int] = None
    days_to_submit: Optional[int] = None
    capability_match_score: Optional[float] = None
    compliance_score: Optional[float] = None
    competitor_count: Optional[int] = None
    notes: Optional[str] = None
    year: Optional[int] = None
