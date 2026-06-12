"""
RFP router — handles document upload and the full analysis pipeline.

Pipeline stages (all triggered via POST /{workspace_id}/analyse):
  upload → process_document → extraction_agent → matching_agent → drafting_agent → scoring_agent
"""
import os
import uuid
import aiofiles
from fastapi import APIRouter, HTTPException, UploadFile, File, BackgroundTasks, status
from bson import ObjectId
from datetime import datetime
from config import get_settings
from database.mongodb import workspaces_col, rfp_documents_col, reports_col
from database.vector_store import delete_workspace_collection
from models.rfp import RFPDocument
from models.workspace import WorkspaceStatus
from services.document_processor import process_document
from agents import extraction_agent, matching_agent, drafting_agent, scoring_agent

router = APIRouter(prefix="/workspaces/{workspace_id}/rfp", tags=["RFP Analysis"])

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".doc"}


async def _set_status(workspace_id: str, s: WorkspaceStatus, **extra):
    await workspaces_col().update_one(
        {"_id": ObjectId(workspace_id)},
        {"$set": {"status": s, "updated_at": datetime.utcnow(), **extra}},
    )


async def _run_pipeline(workspace_id: str, file_path: str, filename: str, sector: str):
    """Full analysis pipeline — runs as a background task."""
    await _set_status(workspace_id, WorkspaceStatus.PROCESSING)
    try:
        # Step 1 — chunk & embed document
        page_count, chunk_count, sections = await process_document(workspace_id, file_path)

        # Step 2 — extract structured data
        extracted = await extraction_agent.run(workspace_id, sections)

        # Step 3 — match requirements against capability library
        matches, checklist = await matching_agent.run(extracted)

        # Step 4 — draft proposal sections
        drafts = await drafting_agent.run(extracted)

        # Step 5 — score the opportunity
        report = await scoring_agent.run(
            workspace_id=workspace_id,
            extracted=extracted,
            matches=matches,
            checklist=checklist,
            sector=sector,
        )

        # Persist everything
        col = rfp_documents_col()
        doc_dict = {
            "workspace_id": workspace_id,
            "filename": filename,
            "file_path": file_path,
            "page_count": page_count,
            "chunk_count": chunk_count,
            "uploaded_at": datetime.utcnow(),
            "extracted_data": extracted.model_dump(),
            "capability_matches": [m.model_dump() for m in matches],
            "compliance_checklist": [c.model_dump() for c in checklist],
            "draft_sections": [d.model_dump() for d in drafts],
        }
        result = await col.insert_one(doc_dict)
        doc_id = str(result.inserted_id)

        report_dict = report.model_dump()
        r_result = await reports_col().insert_one(report_dict)
        report_id = str(r_result.inserted_id)

        await _set_status(
            workspace_id,
            WorkspaceStatus.READY,
            document_id=doc_id,
            report_id=report_id,
        )

    except Exception as exc:
        await _set_status(workspace_id, WorkspaceStatus.ERROR)
        raise exc


@router.post("/upload", status_code=status.HTTP_202_ACCEPTED)
async def upload_rfp(
    workspace_id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
):
    # Validate workspace exists
    ws = await workspaces_col().find_one({"_id": ObjectId(workspace_id)})
    if not ws:
        raise HTTPException(status_code=404, detail="Workspace not found")

    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {ext}")

    settings = get_settings()
    os.makedirs(settings.upload_dir, exist_ok=True)
    save_path = os.path.join(settings.upload_dir, f"{uuid.uuid4()}{ext}")

    async with aiofiles.open(save_path, "wb") as f:
        content = await file.read()
        await f.write(content)

    sector = ws.get("sector", "general")
    background_tasks.add_task(_run_pipeline, workspace_id, save_path, file.filename, sector)

    return {
        "message": "Document uploaded. Analysis started in background.",
        "workspace_id": workspace_id,
        "status": WorkspaceStatus.PROCESSING,
    }


@router.get("/document")
async def get_rfp_document(workspace_id: str):
    col = rfp_documents_col()
    doc = await col.find_one({"workspace_id": workspace_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found — analysis may still be running")
    doc["id"] = str(doc.pop("_id"))
    return doc


@router.get("/compliance-checklist")
async def get_compliance_checklist(workspace_id: str):
    doc = await rfp_documents_col().find_one({"workspace_id": workspace_id}, {"compliance_checklist": 1})
    if not doc:
        raise HTTPException(status_code=404, detail="No document found for this workspace")
    return doc.get("compliance_checklist", [])


@router.get("/draft")
async def get_draft_sections(workspace_id: str):
    doc = await rfp_documents_col().find_one({"workspace_id": workspace_id}, {"draft_sections": 1})
    if not doc:
        raise HTTPException(status_code=404, detail="No document found for this workspace")
    return doc.get("draft_sections", [])


@router.patch("/draft/{question_id}")
async def update_draft_section(workspace_id: str, question_id: str, body: dict):
    """Allow bid managers to edit a generated draft section."""
    col = rfp_documents_col()
    result = await col.update_one(
        {"workspace_id": workspace_id, "draft_sections.question_id": question_id},
        {"$set": {"draft_sections.$.draft_response": body.get("draft_response", "")}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Draft section not found")
    return {"updated": True}


@router.get("/capability-matches")
async def get_capability_matches(workspace_id: str):
    doc = await rfp_documents_col().find_one({"workspace_id": workspace_id}, {"capability_matches": 1})
    if not doc:
        raise HTTPException(status_code=404, detail="No document found")
    return doc.get("capability_matches", [])
