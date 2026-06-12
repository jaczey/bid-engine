"""
Capability Library CRUD
Also handles bulk import from CSV/JSON and syncs new records to ChromaDB.
"""
import uuid
from fastapi import APIRouter, HTTPException, status
from bson import ObjectId
from datetime import datetime
from database.mongodb import capability_library_col
from database.vector_store import upsert_capabilities
from models.capability import CapabilityCreate, Capability

router = APIRouter(prefix="/capabilities", tags=["Capability Library"])


def _to_capability(doc: dict) -> Capability:
    doc["id"] = str(doc.pop("_id"))
    return Capability(**doc)


async def _sync_to_chroma(capability: Capability):
    upsert_capabilities([{
        "id": capability.id,
        "text": capability.to_embedding_text(),
        "sector": capability.sector,
        "client_type": capability.client_type or "",
        "year_completed": capability.year_completed or 0,
        "contract_value": capability.contract_value or 0,
    }])


@router.post("/", response_model=Capability, status_code=status.HTTP_201_CREATED)
async def create_capability(body: CapabilityCreate):
    col = capability_library_col()
    doc = body.model_dump()
    doc["created_at"] = datetime.utcnow()
    result = await col.insert_one(doc)
    doc["id"] = str(result.inserted_id)
    cap = Capability(**doc)
    await _sync_to_chroma(cap)
    return cap


@router.post("/bulk", status_code=status.HTTP_201_CREATED)
async def bulk_import(records: list[CapabilityCreate]):
    col = capability_library_col()
    docs = [r.model_dump() | {"created_at": datetime.utcnow()} for r in records]
    result = await col.insert_many(docs)
    caps = []
    for inserted_id, doc in zip(result.inserted_ids, docs):
        doc["id"] = str(inserted_id)
        cap = Capability(**doc)
        caps.append(cap)
    # Batch sync to ChromaDB
    upsert_capabilities([
        {
            "id": c.id,
            "text": c.to_embedding_text(),
            "sector": c.sector,
            "client_type": c.client_type or "",
            "year_completed": c.year_completed or 0,
            "contract_value": c.contract_value or 0,
        }
        for c in caps
    ])
    return {"inserted": len(caps)}


@router.get("/", response_model=list[Capability])
async def list_capabilities(sector: str | None = None, limit: int = 50):
    col = capability_library_col()
    query = {"sector": {"$regex": sector, "$options": "i"}} if sector else {}
    docs = await col.find(query).limit(limit).to_list(length=limit)
    return [_to_capability(d) for d in docs]


@router.get("/{capability_id}", response_model=Capability)
async def get_capability(capability_id: str):
    col = capability_library_col()
    doc = await col.find_one({"_id": ObjectId(capability_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Capability not found")
    return _to_capability(doc)


@router.put("/{capability_id}", response_model=Capability)
async def update_capability(capability_id: str, body: CapabilityCreate):
    col = capability_library_col()
    update = body.model_dump()
    result = await col.find_one_and_update(
        {"_id": ObjectId(capability_id)},
        {"$set": update},
        return_document=True,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Capability not found")
    cap = _to_capability(result)
    await _sync_to_chroma(cap)
    return cap


@router.delete("/{capability_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_capability(capability_id: str):
    col = capability_library_col()
    result = await col.delete_one({"_id": ObjectId(capability_id)})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Capability not found")
