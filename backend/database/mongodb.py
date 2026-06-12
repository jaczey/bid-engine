from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from config import get_settings

_client: AsyncIOMotorClient | None = None


async def connect_db() -> None:
    global _client
    settings = get_settings()
    _client = AsyncIOMotorClient(settings.mongodb_uri)
    await _client.admin.command("ping")


async def close_db() -> None:
    global _client
    if _client:
        _client.close()


def get_db() -> AsyncIOMotorDatabase:
    settings = get_settings()
    return _client[settings.mongodb_db]


# Collection accessors
def workspaces_col():
    return get_db()["workspaces"]

def rfp_documents_col():
    return get_db()["rfp_documents"]

def capability_library_col():
    return get_db()["capability_library"]

def historical_bids_col():
    return get_db()["historical_bids"]

def evaluation_criteria_col():
    return get_db()["evaluation_criteria"]

def reports_col():
    return get_db()["reports"]
