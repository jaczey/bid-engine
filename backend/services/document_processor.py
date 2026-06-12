"""
Extracts text from PDF/DOCX and splits it into overlapping chunks.
Chunks are stored in ChromaDB (per-workspace collection) for RAG retrieval.
"""
import os
import uuid
import pdfplumber
from docx import Document as DocxDocument
from config import get_settings
from database.vector_store import upsert_rfp_chunks


def _extract_pdf(path: str) -> tuple[str, int]:
    pages = []
    with pdfplumber.open(path) as pdf:
        page_count = len(pdf.pages)
        for page in pdf.pages:
            text = page.extract_text() or ""
            pages.append(text.strip())
    return "\n\n".join(pages), page_count


def _extract_docx(path: str) -> tuple[str, int]:
    doc = DocxDocument(path)
    paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
    full_text = "\n\n".join(paragraphs)
    # Approximate page count: ~350 words per page
    word_count = len(full_text.split())
    page_count = max(1, word_count // 350)
    return full_text, page_count


def extract_text(file_path: str) -> tuple[str, int]:
    ext = os.path.splitext(file_path)[1].lower()
    if ext == ".pdf":
        return _extract_pdf(file_path)
    elif ext in (".docx", ".doc"):
        return _extract_docx(file_path)
    raise ValueError(f"Unsupported file type: {ext}")


def chunk_text(text: str, chunk_size: int, overlap: int) -> list[str]:
    """Sliding window chunker on character level."""
    chunks = []
    start = 0
    while start < len(text):
        end = start + chunk_size
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        start += chunk_size - overlap
    return chunks


def split_into_sections(text: str) -> dict[str, str]:
    """
    Heuristic section splitter: treats lines that are ALL CAPS or end with ':'
    and are short (< 80 chars) as section headers.
    Returns {section_title: section_body}.
    """
    sections: dict[str, str] = {}
    current_title = "PREAMBLE"
    current_lines: list[str] = []

    for line in text.splitlines():
        stripped = line.strip()
        is_header = (
            stripped
            and len(stripped) < 80
            and (stripped.isupper() or (stripped.endswith(":") and len(stripped.split()) <= 8))
        )
        if is_header:
            if current_lines:
                sections[current_title] = "\n".join(current_lines).strip()
            current_title = stripped.rstrip(":")
            current_lines = []
        else:
            current_lines.append(line)

    if current_lines:
        sections[current_title] = "\n".join(current_lines).strip()

    return sections


async def process_document(workspace_id: str, file_path: str) -> tuple[int, int, dict[str, str]]:
    """
    Full pipeline: extract → section-split → chunk → embed → store in ChromaDB.
    Returns (page_count, chunk_count, sections_dict).
    """
    settings = get_settings()
    full_text, page_count = extract_text(file_path)
    sections = split_into_sections(full_text)

    chunks_to_store: list[dict] = []
    for section_title, body in sections.items():
        raw_chunks = chunk_text(body, settings.max_chunk_size, settings.chunk_overlap)
        for idx, chunk_text_val in enumerate(raw_chunks):
            chunks_to_store.append({
                "id": str(uuid.uuid4()),
                "text": chunk_text_val,
                "metadata": {
                    "workspace_id": workspace_id,
                    "section": section_title,
                    "chunk_index": idx,
                },
            })

    upsert_rfp_chunks(workspace_id, chunks_to_store)
    return page_count, len(chunks_to_store), sections
