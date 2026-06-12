from datetime import datetime
from pydantic import BaseModel, Field
from typing import Optional


class CapabilityCreate(BaseModel):
    title: str
    sector: str
    description: str
    certifications: list[str] = []
    year_completed: Optional[int] = None
    contract_value: Optional[float] = None
    duration_months: Optional[int] = None
    client_type: Optional[str] = Field(None, description="government | private | NGO")
    keywords: list[str] = []


class Capability(CapabilityCreate):
    id: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

    def to_embedding_text(self) -> str:
        parts = [
            self.title,
            self.description,
            f"Sector: {self.sector}",
            f"Client: {self.client_type or 'unknown'}",
            "Certifications: " + ", ".join(self.certifications) if self.certifications else "",
            "Keywords: " + ", ".join(self.keywords) if self.keywords else "",
        ]
        return " | ".join(p for p in parts if p)
