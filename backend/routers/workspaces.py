from fastapi import APIRouter, HTTPException, status
from bson import ObjectId
from datetime import datetime
from models.workspace import WorkspaceCreate, Workspace, WorkspaceStatus
from database.mongodb import workspaces_col
from database.vector_store import delete_workspace_collection

router = APIRouter(prefix="/workspaces", tags=["Workspaces"])


def _to_workspace(doc: dict) -> Workspace:
    doc["id"] = str(doc.pop("_id"))
    return Workspace(**doc)


@router.post("/", response_model=Workspace, status_code=status.HTTP_201_CREATED)
async def create_workspace(body: WorkspaceCreate):
    col = workspaces_col()
    doc = body.model_dump()
    doc["status"] = WorkspaceStatus.CREATED
    doc["created_at"] = datetime.utcnow()
    doc["updated_at"] = datetime.utcnow()
    result = await col.insert_one(doc)
    doc["id"] = str(result.inserted_id)
    return Workspace(**doc)


@router.get("/", response_model=list[Workspace])
async def list_workspaces():
    col = workspaces_col()
    docs = await col.find().sort("created_at", -1).to_list(length=100)
    return [_to_workspace(d) for d in docs]


@router.get("/{workspace_id}", response_model=Workspace)
async def get_workspace(workspace_id: str):
    col = workspaces_col()
    doc = await col.find_one({"_id": ObjectId(workspace_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Workspace not found")
    return _to_workspace(doc)


@router.delete("/{workspace_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_workspace(workspace_id: str):
    col = workspaces_col()
    result = await col.delete_one({"_id": ObjectId(workspace_id)})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Workspace not found")
    delete_workspace_collection(workspace_id)
