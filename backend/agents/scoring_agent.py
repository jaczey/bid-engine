"""
Scoring Agent
Calculates win probability and GO/NO-GO decision using:
  - Compliance coverage from the matching agent
  - Historical bid outcomes from MongoDB (same sector/client_type)
  - Budget, deadline and capability gap signals
  - Claude for qualitative risk/strength synthesis
"""
import statistics
from database.mongodb import historical_bids_col
from services.claude_service import complete_json
from models.rfp import ExtractedData, CapabilityMatch, ComplianceItem
from models.bid import WinProbabilityReport, BidScoreCriteria, GoNoGoDecision

SYSTEM_PROMPT = """You are a bid strategy expert. Assess the win probability and key risks/
strengths for a proposal given the scoring data below."""

SYNTHESIS_PROMPT = """Bid Scoring Summary:
- Sector: {sector}
- Compliance coverage: {compliance_pct:.0f}%
- Capability gaps: {gap_count}
- Capability match avg: {avg_match:.2f}
- Historical win rate (same sector): {historical_win_rate:.0f}%
- Budget alignment score: {budget_score:.0f}/100
- Mandatory requirements passed: {mandatory_pass}/{mandatory_total}

Based on the above provide:
1. decision_rationale: 2-3 sentence justification for the GO/NO-GO decision
2. risk_flags: list of up to 5 specific risk strings
3. strengths: list of up to 5 specific strength strings

Return JSON with exactly these keys."""


async def _get_historical_stats(sector: str) -> tuple[float, int]:
    """Returns (win_rate 0-1, count_of_similar_bids)."""
    col = historical_bids_col()
    cursor = col.find({"sector": {"$regex": sector, "$options": "i"}})
    bids = await cursor.to_list(length=200)
    if not bids:
        return 0.5, 0  # default to neutral if no history
    wins = sum(1 for b in bids if b.get("outcome", "").lower() == "win")
    return wins / len(bids), len(bids)


def _compliance_score(checklist: list[ComplianceItem]) -> tuple[float, int, int]:
    """Returns (coverage_pct, mandatory_pass, mandatory_total)."""
    mandatory = [c for c in checklist if c.category == "mandatory"]
    mandatory_total = len(mandatory)
    mandatory_pass = sum(1 for c in mandatory if c.status == "pass")
    total = len(checklist)
    passed = sum(1 for c in checklist if c.status in ("pass", "partial"))
    coverage = (passed / total * 100) if total > 0 else 0
    return coverage, mandatory_pass, mandatory_total


def _capability_stats(matches: list[CapabilityMatch]) -> tuple[float, int]:
    scores = [m.match_score for m in matches]
    avg = statistics.mean(scores) if scores else 0
    gap_count = sum(1 for m in matches if m.gap_flag)
    return avg, gap_count


def _budget_alignment_score(estimated_budget: str | None) -> float:
    """
    Heuristic: if no budget stated assume neutral 50.
    In a real system you'd compare against contract value history.
    """
    if not estimated_budget:
        return 50.0
    # If budget contains a number > 1M assume large contract: slight advantage
    import re
    nums = re.findall(r"[\d,]+", estimated_budget.replace(" ", ""))
    for n in nums:
        val = float(n.replace(",", ""))
        if val >= 1_000_000:
            return 70.0
        if val >= 100_000:
            return 60.0
    return 50.0


async def run(
    workspace_id: str,
    extracted: ExtractedData,
    matches: list[CapabilityMatch],
    checklist: list[ComplianceItem],
    sector: str,
) -> WinProbabilityReport:

    historical_win_rate, similar_count = await _get_historical_stats(sector)
    compliance_pct, mandatory_pass, mandatory_total = _compliance_score(checklist)
    avg_match, gap_count = _capability_stats(matches)
    budget_score = _budget_alignment_score(extracted.estimated_budget)

    # Weighted scoring rubric
    criteria: list[BidScoreCriteria] = [
        BidScoreCriteria(
            criterion="Compliance Coverage",
            score=compliance_pct,
            weight=0.30,
            notes=f"{mandatory_pass}/{mandatory_total} mandatory requirements met",
        ),
        BidScoreCriteria(
            criterion="Capability Match",
            score=avg_match * 100,
            weight=0.25,
            notes=f"{gap_count} capability gaps identified",
        ),
        BidScoreCriteria(
            criterion="Historical Win Rate",
            score=historical_win_rate * 100,
            weight=0.20,
            notes=f"Based on {similar_count} similar bids",
        ),
        BidScoreCriteria(
            criterion="Budget Alignment",
            score=budget_score,
            weight=0.15,
            notes=f"Estimated budget: {extracted.estimated_budget or 'not stated'}",
        ),
        BidScoreCriteria(
            criterion="Mandatory Requirements",
            score=(mandatory_pass / max(mandatory_total, 1)) * 100,
            weight=0.10,
            notes="Hard pass/fail criteria",
        ),
    ]

    overall_score = sum(c.score * c.weight for c in criteria)
    win_probability = overall_score / 100

    if overall_score >= 70:
        decision = GoNoGoDecision.GO
    elif overall_score >= 50:
        decision = GoNoGoDecision.CONDITIONAL
    else:
        decision = GoNoGoDecision.NO_GO

    synthesis = await complete_json(
        system=SYSTEM_PROMPT,
        user=SYNTHESIS_PROMPT.format(
            sector=sector,
            compliance_pct=compliance_pct,
            gap_count=gap_count,
            avg_match=avg_match,
            historical_win_rate=historical_win_rate * 100,
            budget_score=budget_score,
            mandatory_pass=mandatory_pass,
            mandatory_total=mandatory_total,
        ),
    )

    return WinProbabilityReport(
        workspace_id=workspace_id,
        overall_score=round(overall_score, 2),
        win_probability=round(win_probability, 4),
        decision=decision,
        decision_rationale=synthesis.get("decision_rationale", ""),
        criteria_scores=criteria,
        compliance_coverage=round(compliance_pct, 2),
        capability_gap_count=gap_count,
        similar_bids_count=similar_count,
        historical_win_rate=round(historical_win_rate, 4),
        risk_flags=synthesis.get("risk_flags", []),
        strengths=synthesis.get("strengths", []),
    )
