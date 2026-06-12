from datetime import datetime
from enum import Enum
from pydantic import BaseModel, Field
from typing import Optional


class WorkspaceStatus(str, Enum):
    CREATED = "created"
    PROCESSING = "processing"
    READY = "ready"
    ERROR = "error"


class WorkspaceCreate(BaseModel):
    name: str
    rfp_type: str = Field(description="RFP | RFQ | Tender")
    sector: str = Field(description="IT services | construction | logistics | other")
    description: Optional[str] = None


class Workspace(BaseModel):
    id: str
    name: str
    rfp_type: str
    sector: str
    description: Optional[str] = None
    status: WorkspaceStatus = WorkspaceStatus.CREATED
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    document_id: Optional[str] = None
    report_id: Optional[str] = None
