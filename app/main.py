import glob
import json
import os
import shutil
import time
import uuid

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.chunking import chunk_text
from app.extract import SUPPORTED, extract_text
from app.ner import extract_custom_entities, extract_entities
from app.vectorstore import (
    add_document, delete_document, get_chunks, list_documents, search,
)

app = FastAPI(title="Cognitive Document System - Pilot")
os.makedirs("uploads", exist_ok=True)
os.makedirs("entities", exist_ok=True)


def _entity_path(doc_id: str) -> str:
    return os.path.join("entities", f"{doc_id}.json")


def _parse_labels(raw: str) -> list[str]:
    """Turn 'invoice number, vessel name' into ['invoice number', 'vessel name']."""
    return [label.strip() for label in raw.split(",") if label.strip()]


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/upload")
def upload(
    file: UploadFile = File(...),
    custom_entities: str = Form(""),
):
    filename = os.path.basename(file.filename)
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if ext not in SUPPORTED:
        raise HTTPException(400, f"Unsupported file type. Allowed: {sorted(SUPPORTED)}")

    doc_id = uuid.uuid4().hex[:8]
    path = os.path.join("uploads", f"{doc_id}_{filename}")
    with open(path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    start = time.time()
    try:
        text = extract_text(path)
    except Exception as e:
        os.remove(path)
        raise HTTPException(422, f"Could not read file: {e}")

    if not text.strip():
        os.remove(path)
        raise HTTPException(422, "No text could be extracted from this file.")

    chunks = chunk_text(text)
    add_document(doc_id, filename, chunks)

    # Default entities always run
    default = extract_entities(chunks)

    # Custom entities run only if the user asked for them
    labels = _parse_labels(custom_entities)
    custom = extract_custom_entities(chunks, labels) if labels else {}

    record = {
        "doc_id": doc_id,
        "filename": filename,
        "entities": default,
        "custom_requested": labels,
        "custom": custom,
    }
    with open(_entity_path(doc_id), "w", encoding="utf-8") as f:
        json.dump(record, f, indent=2)

    return {
        "doc_id": doc_id,
        "filename": filename,
        "characters": len(text),
        "chunks": len(chunks),
        "entities": default,
        "custom_entities": custom,
        "processing_seconds": round(time.time() - start, 2),
    }


@app.get("/documents/{doc_id}/entities")
def document_entities(doc_id: str):
    """Return default and custom entities together."""
    path = _entity_path(doc_id)
    if not os.path.exists(path):
        raise HTTPException(404, "No entities found for this document.")
    with open(path, encoding="utf-8") as f:
        return json.load(f)


class CustomEntityRequest(BaseModel):
    entities: list[str]          # e.g. ["invoice number", "vessel name"]
    threshold: float = 0.5       # lower = finds more, higher = stricter


@app.post("/documents/{doc_id}/custom-entities")
def custom_entities_endpoint(doc_id: str, req: CustomEntityRequest):
    """Add more custom entity types to an already uploaded document."""
    chunks = get_chunks(doc_id)
    if not chunks:
        raise HTTPException(404, "Document not found.")

    start = time.time()
    result = extract_custom_entities(chunks, req.entities, req.threshold)

    path = _entity_path(doc_id)
    record = {"doc_id": doc_id, "entities": {}, "custom_requested": [], "custom": {}}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            record = json.load(f)
    record.setdefault("custom", {}).update(result)
    record["custom_requested"] = sorted(
        set(record.get("custom_requested", [])) | set(req.entities)
    )
    with open(path, "w", encoding="utf-8") as f:
        json.dump(record, f, indent=2)

    return {
        "doc_id": doc_id,
        "requested": req.entities,
        "results": result,
        "seconds": round(time.time() - start, 2),
    }


@app.get("/search")
def semantic_search(q: str, k: int = 5):
    start = time.time()
    results = search(q, k)
    return {
        "query": q,
        "search_seconds": round(time.time() - start, 3),
        "results": results,
    }


@app.get("/documents")
def documents():
    return list_documents()


@app.delete("/documents/{doc_id}")
def remove_document(doc_id: str):
    delete_document(doc_id)
    for f in glob.glob(os.path.join("uploads", f"{doc_id}_*")):
        os.remove(f)
    if os.path.exists(_entity_path(doc_id)):
        os.remove(_entity_path(doc_id))
    return {"deleted": doc_id}