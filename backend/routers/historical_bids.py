from fastapi import APIRouter, HTTPException, status
from bson import ObjectId
from datetime import datetime
from database.mongodb import historical_bids_col
from models.bid import HistoricalBid

router = APIRouter(prefix="/historical-bids", tags=["Historical Bids"])


def _to_bid(doc: dict) -> HistoricalBid:
    doc["id"] = str(doc.pop("_id"))
    return HistoricalBid(**doc)


@router.post("/bulk", status_code=status.HTTP_201_CREATED)
async def bulk_import(records: list[dict]):
    """Accept raw dicts to match the 18-column dataset format."""
    col = historical_bids_col()
    result = await col.insert_many(records)
    return {"inserted": len(result.inserted_ids)}


@router.get("/", response_model=list[HistoricalBid])
async def list_bids(sector: str | None = None, outcome: str | None = None, limit: int = 50):
    col = historical_bids_col()
    query: dict = {}
    if sector:
        query["sector"] = {"$regex": sector, "$options": "i"}
    if outcome:
        query["outcome"] = outcome.lower()
    docs = await col.find(query).limit(limit).to_list(length=limit)
    return [_to_bid(d) for d in docs]


@router.get("/{bid_id}", response_model=HistoricalBid)
async def get_bid(bid_id: str):
    doc = await historical_bids_col().find_one({"_id": ObjectId(bid_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Bid not found")
    return _to_bid(doc)


@router.delete("/{bid_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_bid(bid_id: str):
    result = await historical_bids_col().delete_one({"_id": ObjectId(bid_id)})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Bid not found")
