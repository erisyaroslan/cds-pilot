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
from app.categorize import (
    add_folder, assign, delete_folder, documents_in_folder, get_assignment,
    list_folders, remove_assignment, suggest_folders,
)
from app.rag import answer_question
from app.auth_routes import router as auth_router

app = FastAPI(title="Cognitive Document System - Pilot")
app.include_router(auth_router)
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

    try:
        folder_suggestion = suggest_folders(doc_id)
    except Exception:
        folder_suggestion = None

    return {
        "doc_id": doc_id,
        "filename": filename,
        "characters": len(text),
        "chunks": len(chunks),
        "entities": default, "folder_suggestion": folder_suggestion,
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

class FolderRequest(BaseModel):
    name: str
    description: str = ""
    keywords: list[str] = []


class AssignRequest(BaseModel):
    folder: str


@app.post("/folders")
def create_folder(req: FolderRequest):
    try:
        return add_folder(req.name, req.description, req.keywords)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/folders")
def folders():
    return list_folders()


@app.delete("/folders/{name}")
def remove_folder(name: str):
    if not delete_folder(name):
        raise HTTPException(404, "Folder not found.")
    return {"deleted": name}


@app.get("/folders/{name}/documents")
def folder_documents(name: str):
    ids = set(documents_in_folder(name))
    return [d for d in list_documents() if d["doc_id"] in ids]


@app.post("/documents/{doc_id}/suggest-folder")
def suggest(doc_id: str):
    """Suggestion only. Nothing is filed until the user confirms."""
    try:
        return suggest_folders(doc_id)
    except LookupError as e:
        raise HTTPException(404, str(e))


@app.post("/documents/{doc_id}/folder")
def confirm_folder(doc_id: str, req: AssignRequest):
    """The user confirmed (or chose) a folder."""
    try:
        return {"doc_id": doc_id, "folder": assign(doc_id, req.folder)}
    except LookupError as e:
        raise HTTPException(404, str(e))


@app.get("/documents/{doc_id}/folder")
def document_folder(doc_id: str):
    return {"doc_id": doc_id, "folder": get_assignment(doc_id)}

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
        remove_assignment(doc_id)
    return {"deleted": doc_id}

class ChatRequest(BaseModel):
    question: str
    doc_id: str | None = None     #search one document only
    folder: str | None = None     #or search one folder only
    k: int = 5                    #how many chunks to read


@app.post("/chat")
def chat(req: ChatRequest):
    question = req.question.strip()
    if not question:
        raise HTTPException(400, "Please type a question.")

    doc_ids = None
    if req.doc_id:
        doc_ids = [req.doc_id]
    elif req.folder:
        doc_ids = documents_in_folder(req.folder)

    start = time.time()
    try:
        result = answer_question(question, doc_ids, req.k)
    except RuntimeError as e:
        raise HTTPException(503, str(e))
    result["seconds"] = round(time.time() - start, 2)
    return result