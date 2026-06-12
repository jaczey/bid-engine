from fastapi import APIRouter, HTTPException
from bson import ObjectId
from database.mongodb import reports_col, workspaces_col, rfp_documents_col
from models.bid import WinProbabilityReport

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.get("/{workspace_id}", response_model=WinProbabilityReport)
async def get_report(workspace_id: str):
    doc = await reports_col().find_one({"workspace_id": workspace_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Report not found — analysis may still be running")
    doc.pop("_id", None)
    return WinProbabilityReport(**doc)


@router.get("/{workspace_id}/full")
async def get_full_workspace_report(workspace_id: str):
    """Returns everything: workspace meta, extracted data, checklist, drafts, and score report."""
    ws = await workspaces_col().find_one({"_id": ObjectId(workspace_id)})
    if not ws:
        raise HTTPException(status_code=404, detail="Workspace not found")
    ws["id"] = str(ws.pop("_id"))

    rfp_doc = await rfp_documents_col().find_one({"workspace_id": workspace_id})
    if rfp_doc:
        rfp_doc["id"] = str(rfp_doc.pop("_id"))

    report = await reports_col().find_one({"workspace_id": workspace_id})
    if report:
        report.pop("_id", None)

    return {
        "workspace": ws,
        "rfp_document": rfp_doc,
        "win_probability_report": report,
    }


@router.get("/")
async def list_reports(limit: int = 20):
    """List recent reports across all workspaces with key metrics."""
    col = reports_col()
    docs = await col.find({}, {
        "workspace_id": 1,
        "overall_score": 1,
        "win_probability": 1,
        "decision": 1,
        "compliance_coverage": 1,
        "capability_gap_count": 1,
        "created_at": 1,
    }).sort("created_at", -1).limit(limit).to_list(length=limit)
    for d in docs:
        d["id"] = str(d.pop("_id"))
    return docs


@router.get("/historical-bids/summary")
async def historical_bids_summary():
    """Aggregate win/loss stats from the historical bids collection."""
    from database.mongodb import historical_bids_col
    col = historical_bids_col()
    pipeline = [
        {"$group": {
            "_id": {"sector": "$sector", "outcome": "$outcome"},
            "count": {"$sum": 1},
            "avg_eval_score": {"$avg": "$evaluation_score"},
        }},
        {"$sort": {"_id.sector": 1}},
    ]
    results = await col.aggregate(pipeline).to_list(length=200)
    for r in results:
        r["sector"] = r["_id"]["sector"]
        r["outcome"] = r["_id"]["outcome"]
        del r["_id"]
    return results
