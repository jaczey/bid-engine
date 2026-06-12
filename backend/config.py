from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    anthropic_api_key: str
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db: str = "bid_engine"
    chroma_persist_dir: str = "./chroma_data"
    upload_dir: str = "./uploads"
    embedding_model: str = "all-MiniLM-L6-v2"
    claude_model: str = "claude-sonnet-4-6"
    max_chunk_size: int = 1500
    chunk_overlap: int = 200
    top_k_capabilities: int = 5

    class Config:
        env_file = ".env"


@lru_cache
def get_settings() -> Settings:
    return Settings()
