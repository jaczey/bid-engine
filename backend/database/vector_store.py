"""
ChromaDB vector store — two collections:
  - capability_library: embeddings of all company capability records
  - rfp_chunks: per-workspace embeddings of RFP document chunks (namespaced by workspace_id)
"""
import chromadb
from chromadb.config import Settings as ChromaSettings
from sentence_transformers import SentenceTransformer
from config import get_settings

_chroma_client: chromadb.PersistentClient | None = None
_embedder: SentenceTransformer | None = None


def get_chroma() -> chromadb.PersistentClient:
    global _chroma_client
    if _chroma_client is None:
        settings = get_settings()
        _chroma_client = chromadb.PersistentClient(
            path=settings.chroma_persist_dir,
            settings=ChromaSettings(anonymized_telemetry=False),
        )
    return _chroma_client


def get_embedder() -> SentenceTransformer:
    global _embedder
    if _embedder is None:
        settings = get_settings()
        _embedder = SentenceTransformer(settings.embedding_model)
    return _embedder


def embed(texts: list[str]) -> list[list[float]]:
    return get_embedder().encode(texts, convert_to_numpy=True).tolist()


# ── Collection helpers ────────────────────────────────────────────────────────

def capability_collection():
    return get_chroma().get_or_create_collection(
        name="capability_library",
        metadata={"hnsw:space": "cosine"},
    )


def rfp_chunks_collection(workspace_id: str):
    """One collection per workspace so data stays isolated."""
    return get_chroma().get_or_create_collection(
        name=f"rfp_{workspace_id}",
        metadata={"hnsw:space": "cosine"},
    )


# ── Capability library ────────────────────────────────────────────────────────

def upsert_capabilities(records: list[dict]) -> None:
    """
    records: list of capability dicts, each must have 'id' and 'text' keys.
    Extra keys go into metadata.
    """
    col = capability_collection()
    ids = [str(r["id"]) for r in records]
    texts = [r["text"] for r in records]
    metadatas = [
        {k: v for k, v in r.items() if k not in ("id", "text")}
        for r in records
    ]
    vectors = embed(texts)
    col.upsert(ids=ids, embeddings=vectors, documents=texts, metadatas=metadatas)


def query_capabilities(query: str, top_k: int = 5) -> list[dict]:
    col = capability_collection()
    vec = embed([query])
    results = col.query(query_embeddings=vec, n_results=top_k)
    hits = []
    for i, doc_id in enumerate(results["ids"][0]):
        hits.append({
            "id": doc_id,
            "text": results["documents"][0][i],
            "metadata": results["metadatas"][0][i],
            "score": 1 - results["distances"][0][i],  # cosine similarity
        })
    return hits


# ── RFP chunks ────────────────────────────────────────────────────────────────

def upsert_rfp_chunks(workspace_id: str, chunks: list[dict]) -> None:
    """chunks: list of {id, text, metadata}"""
    col = rfp_chunks_collection(workspace_id)
    ids = [str(c["id"]) for c in chunks]
    texts = [c["text"] for c in chunks]
    metadatas = [c.get("metadata", {}) for c in chunks]
    vectors = embed(texts)
    col.upsert(ids=ids, embeddings=vectors, documents=texts, metadatas=metadatas)


def query_rfp_chunks(workspace_id: str, query: str, top_k: int = 5) -> list[dict]:
    col = rfp_chunks_collection(workspace_id)
    vec = embed([query])
    results = col.query(query_embeddings=vec, n_results=top_k)
    hits = []
    for i, doc_id in enumerate(results["ids"][0]):
        hits.append({
            "id": doc_id,
            "text": results["documents"][0][i],
            "metadata": results["metadatas"][0][i],
            "score": 1 - results["distances"][0][i],
        })
    return hits


def delete_workspace_collection(workspace_id: str) -> None:
    try:
        get_chroma().delete_collection(f"rfp_{workspace_id}")
    except Exception:
        pass
