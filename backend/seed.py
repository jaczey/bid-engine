"""
Seed script — populates MongoDB with sample capability library, historical bids,
and evaluation criteria taxonomy.

Run: python seed.py
"""
import asyncio
import os
import sys
from datetime import datetime
from motor.motor_asyncio import AsyncIOMotorClient

# Allow running from the backend directory
sys.path.insert(0, os.path.dirname(__file__))
os.environ.setdefault("ANTHROPIC_API_KEY", "placeholder")

from config import get_settings
from database.vector_store import upsert_capabilities
from models.capability import Capability

CAPABILITY_RECORDS = [
    {"title": "National Highway Procurement System", "sector": "construction",
     "description": "Designed and implemented a 450km national highway digital procurement tracking system for Ministry of Public Works. Managed multi-contractor coordination across 12 regions.",
     "certifications": ["ISO 9001", "PMP"], "year_completed": 2023, "contract_value": 8_500_000,
     "duration_months": 24, "client_type": "government", "keywords": ["procurement", "highway", "construction", "government", "ERP"]},
    {"title": "Cloud ERP for Logistics Giant", "sector": "IT services",
     "description": "Delivered a full Azure-based ERP migration for a regional logistics company covering 8 countries, including supply chain modules and customs documentation automation.",
     "certifications": ["Microsoft Gold Partner", "ISO 27001"], "year_completed": 2024, "contract_value": 3_200_000,
     "duration_months": 18, "client_type": "private", "keywords": ["ERP", "cloud", "logistics", "Azure", "supply chain"]},
    {"title": "Smart Port Logistics Platform", "sector": "logistics",
     "description": "Built an IoT-integrated cargo tracking platform for a major seaport authority, processing 2M+ container events per day with real-time dashboard reporting.",
     "certifications": ["ISO 27001", "SOC 2 Type II"], "year_completed": 2022, "contract_value": 5_100_000,
     "duration_months": 20, "client_type": "government", "keywords": ["IoT", "port", "logistics", "cargo", "real-time", "tracking"]},
    {"title": "Government Payroll Automation", "sector": "IT services",
     "description": "Automated payroll processing for 45,000 civil servants across 6 ministries, reducing processing time by 70% and eliminating manual entry errors.",
     "certifications": ["ISO 9001", "CMMI Level 3"], "year_completed": 2023, "contract_value": 2_800_000,
     "duration_months": 14, "client_type": "government", "keywords": ["payroll", "automation", "government", "HR", "civil service"]},
    {"title": "E-Procurement Portal for Municipalities", "sector": "IT services",
     "description": "Developed a unified e-procurement portal for 22 municipalities, enabling competitive bid submission, supplier verification, and contract lifecycle management.",
     "certifications": ["ISO 27001", "PMP"], "year_completed": 2021, "contract_value": 1_900_000,
     "duration_months": 16, "client_type": "government", "keywords": ["e-procurement", "portal", "municipalities", "supplier", "contract"]},
    {"title": "Cold Chain Logistics Optimization", "sector": "logistics",
     "description": "Optimized cold chain distribution routes for a pharmaceutical distributor covering 340 delivery points, reducing spoilage by 35% through predictive routing algorithms.",
     "certifications": ["GDP", "ISO 9001"], "year_completed": 2023, "contract_value": 1_200_000,
     "duration_months": 10, "client_type": "private", "keywords": ["cold chain", "pharma", "logistics", "routing", "optimization"]},
    {"title": "Cybersecurity Audit — National Bank", "sector": "IT services",
     "description": "Conducted a comprehensive VAPT and cybersecurity framework assessment for a central bank covering 120+ systems, delivering ISO 27001 gap analysis and remediation roadmap.",
     "certifications": ["CISSP", "CEH", "ISO 27001"], "year_completed": 2024, "contract_value": 900_000,
     "duration_months": 6, "client_type": "government", "keywords": ["cybersecurity", "VAPT", "audit", "ISO 27001", "banking"]},
    {"title": "Residential Complex — 1200 Units", "sector": "construction",
     "description": "General contractor for a 1,200-unit affordable housing development, delivered on schedule under FIDIC contract terms with full LEED Silver certification.",
     "certifications": ["FIDIC", "LEED Silver", "ISO 14001"], "year_completed": 2022, "contract_value": 42_000_000,
     "duration_months": 36, "client_type": "government", "keywords": ["housing", "construction", "FIDIC", "LEED", "residential"]},
    {"title": "AI Document Processing Platform", "sector": "IT services",
     "description": "Deployed an ML-powered document classification and data extraction platform for an insurance group, processing 500K documents per month with 97% accuracy.",
     "certifications": ["ISO 27001"], "year_completed": 2024, "contract_value": 1_500_000,
     "duration_months": 12, "client_type": "private", "keywords": ["AI", "ML", "document processing", "OCR", "insurance", "automation"]},
    {"title": "Fleet Management System — Transport Authority", "sector": "logistics",
     "description": "Implemented a GPS-enabled fleet management system for a national transport authority covering 3,400 vehicles with fuel monitoring, maintenance alerts, and driver behaviour analytics.",
     "certifications": ["ISO 9001", "PMP"], "year_completed": 2023, "contract_value": 3_700_000,
     "duration_months": 18, "client_type": "government", "keywords": ["fleet", "GPS", "transport", "vehicles", "telematics"]},
]

HISTORICAL_BIDS = [
    {"sector": "IT services", "client_type": "government", "contract_value": 2_500_000, "outcome": "win",
     "evaluation_score": 84.5, "bid_team_size": 4, "days_to_submit": 21, "capability_match_score": 0.88,
     "compliance_score": 0.95, "competitor_count": 5, "year": 2023},
    {"sector": "IT services", "client_type": "government", "contract_value": 800_000, "outcome": "loss",
     "evaluation_score": 62.0, "bid_team_size": 3, "days_to_submit": 14, "capability_match_score": 0.60,
     "compliance_score": 0.75, "competitor_count": 8, "year": 2023},
    {"sector": "construction", "client_type": "government", "contract_value": 15_000_000, "outcome": "win",
     "evaluation_score": 90.0, "bid_team_size": 6, "days_to_submit": 45, "capability_match_score": 0.92,
     "compliance_score": 0.98, "competitor_count": 3, "year": 2022},
    {"sector": "logistics", "client_type": "private", "contract_value": 1_100_000, "outcome": "win",
     "evaluation_score": 78.5, "bid_team_size": 3, "days_to_submit": 18, "capability_match_score": 0.80,
     "compliance_score": 0.90, "competitor_count": 4, "year": 2023},
    {"sector": "IT services", "client_type": "private", "contract_value": 350_000, "outcome": "loss",
     "evaluation_score": 55.0, "bid_team_size": 2, "days_to_submit": 10, "capability_match_score": 0.50,
     "compliance_score": 0.70, "competitor_count": 10, "year": 2022},
    {"sector": "construction", "client_type": "government", "contract_value": 7_500_000, "outcome": "loss",
     "evaluation_score": 68.0, "bid_team_size": 5, "days_to_submit": 30, "capability_match_score": 0.72,
     "compliance_score": 0.80, "competitor_count": 6, "year": 2023},
    {"sector": "logistics", "client_type": "government", "contract_value": 4_200_000, "outcome": "win",
     "evaluation_score": 88.0, "bid_team_size": 4, "days_to_submit": 25, "capability_match_score": 0.90,
     "compliance_score": 0.96, "competitor_count": 4, "year": 2024},
    {"sector": "IT services", "client_type": "government", "contract_value": 3_100_000, "outcome": "win",
     "evaluation_score": 82.0, "bid_team_size": 5, "days_to_submit": 28, "capability_match_score": 0.85,
     "compliance_score": 0.92, "competitor_count": 7, "year": 2024},
    {"sector": "IT services", "client_type": "NGO", "contract_value": 450_000, "outcome": "win",
     "evaluation_score": 76.0, "bid_team_size": 3, "days_to_submit": 20, "capability_match_score": 0.75,
     "compliance_score": 0.88, "competitor_count": 3, "year": 2023},
    {"sector": "construction", "client_type": "private", "contract_value": 22_000_000, "outcome": "win",
     "evaluation_score": 91.0, "bid_team_size": 7, "days_to_submit": 40, "capability_match_score": 0.93,
     "compliance_score": 0.99, "competitor_count": 2, "year": 2024},
]

EVALUATION_CRITERIA_TAXONOMY = [
    {"criterion": "Technical Approach", "sector": "all", "typical_weight": 0.30,
     "description": "Quality of methodology, innovation, and fit to requirements"},
    {"criterion": "Past Experience", "sector": "all", "typical_weight": 0.20,
     "description": "Relevance and volume of similar completed projects"},
    {"criterion": "Team Qualifications", "sector": "all", "typical_weight": 0.15,
     "description": "CVs, certifications, and domain expertise of proposed team"},
    {"criterion": "Financial Proposal", "sector": "all", "typical_weight": 0.25,
     "description": "Price competitiveness, breakdown clarity, value for money"},
    {"criterion": "Compliance to Specifications", "sector": "all", "typical_weight": 0.10,
     "description": "Mandatory technical specification adherence"},
    {"criterion": "Local Content", "sector": "construction", "typical_weight": 0.10,
     "description": "% of local workforce and materials used"},
    {"criterion": "Environmental Management Plan", "sector": "construction", "typical_weight": 0.08,
     "description": "ISO 14001 or equivalent EMP submitted"},
    {"criterion": "Cybersecurity Posture", "sector": "IT services", "typical_weight": 0.12,
     "description": "ISO 27001, VAPT history, incident response plan"},
    {"criterion": "SLA & Support Terms", "sector": "IT services", "typical_weight": 0.10,
     "description": "Uptime commitments, response times, escalation procedures"},
    {"criterion": "Supply Chain Resilience", "sector": "logistics", "typical_weight": 0.15,
     "description": "Contingency plans, multi-sourcing, backup carrier arrangements"},
    {"criterion": "Fleet Capacity", "sector": "logistics", "typical_weight": 0.12,
     "description": "Number of owned vs leased vehicles, geographic coverage"},
    {"criterion": "Financial Stability", "sector": "all", "typical_weight": 0.08,
     "description": "Audited accounts, bank solvency letter, turnover thresholds"},
    {"criterion": "Dispute Resolution Mechanism", "sector": "all", "typical_weight": 0.05,
     "description": "Arbitration clause, FIDIC or equivalent reference"},
    {"criterion": "Delivery Timeline", "sector": "all", "typical_weight": 0.10,
     "description": "Realistic Gantt chart, milestone definitions"},
    {"criterion": "References / Client Testimonials", "sector": "all", "typical_weight": 0.07,
     "description": "Minimum 3 verifiable references from comparable projects"},
]


async def seed():
    settings = get_settings()
    client = AsyncIOMotorClient(settings.mongodb_uri)
    db = client[settings.mongodb_db]

    # Clear existing seed data
    await db["capability_library"].delete_many({})
    await db["historical_bids"].delete_many({})
    await db["evaluation_criteria"].delete_many({})

    # Insert capabilities
    result = await db["capability_library"].insert_many(CAPABILITY_RECORDS)
    print(f"Inserted {len(result.inserted_ids)} capability records")

    # Sync to ChromaDB
    chroma_records = []
    for doc, inserted_id in zip(CAPABILITY_RECORDS, result.inserted_ids):
        cap = Capability(id=str(inserted_id), **doc)
        chroma_records.append({
            "id": cap.id,
            "text": cap.to_embedding_text(),
            "sector": cap.sector,
            "client_type": cap.client_type or "",
            "year_completed": cap.year_completed or 0,
            "contract_value": cap.contract_value or 0,
        })
    upsert_capabilities(chroma_records)
    print(f"Synced {len(chroma_records)} records to ChromaDB")

    # Insert historical bids
    result = await db["historical_bids"].insert_many(HISTORICAL_BIDS)
    print(f"Inserted {len(result.inserted_ids)} historical bid records")

    # Insert evaluation criteria taxonomy
    result = await db["evaluation_criteria"].insert_many(EVALUATION_CRITERIA_TAXONOMY)
    print(f"Inserted {len(result.inserted_ids)} evaluation criteria entries")

    client.close()
    print("Seed complete.")


if __name__ == "__main__":
    asyncio.run(seed())
