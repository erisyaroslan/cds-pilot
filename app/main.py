import glob
import hashlib
import os
import shutil
import time
import uuid

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

from app import documents_db
from app.auth_routes import get_current_user
from app.auth_routes import router as auth_router
from app.categorize import (
    add_folder, assign, delete_folder, documents_in_folder, get_folder,
    list_folders, suggest_folders, update_folder,
)
from app.chunking import chunk_text
from app.extract import SUPPORTED, extract_text
from app.ner import extract_custom_entities, extract_entities
from app.rag import answer_question
from app.vectorstore import add_document, delete_document, get_chunks, search

app = FastAPI(title="Cognitive Document System - Pilot")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth_router)
os.makedirs("uploads", exist_ok=True)
MAX_UPLOAD_MB = 20
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024


#helpers
def _parse_labels(raw: str) -> list[str]:
    return [label.strip() for label in raw.split(",") if label.strip()]


def get_document(doc_id: str, user: dict) -> dict:
    doc = documents_db.get(doc_id)
    if doc is None or doc.get("department_id") != user["department_id"]:
        raise HTTPException(404, "Document not found.")
    return doc


def require_uploader(doc: dict, user: dict) -> None:
    if doc.get("uploaded_by") != user["uid"]:
        raise HTTPException(403, "Only the person who uploaded this document can do that.")


@app.get("/health")
def health():
    return {"status": "ok"}


#upload
@app.post("/upload")
def upload(
    file: UploadFile = File(...),
    custom_entities: str = Form(""),
    user: dict = Depends(get_current_user),
):
    filename = os.path.basename(file.filename or "")
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if ext not in SUPPORTED:
        raise HTTPException(400, f"Unsupported file type. Allowed: {sorted(SUPPORTED)}")
    dept = user["department_id"]

    doc_id = uuid.uuid4().hex[:8]
    path = os.path.join("uploads", f"{doc_id}_{filename}")
    digest = hashlib.sha256()
    size = 0
    too_big = False
    with open(path, "wb") as out:
        while block := file.file.read(1024 * 1024):
            size += len(block)
            if size > MAX_UPLOAD_BYTES:
                too_big = True
                break
            digest.update(block)
            out.write(block)
    if too_big:
        os.remove(path)      # remove after the file is closed, which Windows requires
        raise HTTPException(413, f"File is too large. The limit is {MAX_UPLOAD_MB} MB.")
    file_hash = digest.hexdigest()

    #not store same file twice in same dept
    existing = documents_db.find_duplicate(dept, file_hash)
    if existing:
        os.remove(path)
        raise HTTPException(409, {
            "message": "This file is already in your department's documents.",
            "existing_doc_id": existing["doc_id"],
            "filename": existing["filename"],
            "uploaded_by": existing.get("uploaded_by_name"),
        })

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
    labels = list(dict.fromkeys(_parse_labels(custom_entities)))
    try:
        add_document(doc_id, filename, chunks, dept)
        default = extract_entities(chunks)
        custom = extract_custom_entities(chunks, labels) if labels else {}
        documents_db.create(doc_id, {
            "filename": filename,
            "department_id": dept,
            "uploaded_by": user["uid"],
            "uploaded_by_name": user["name"],
            "file_hash": file_hash,
            "status": "ready",
            "folder": None,
            "chunks": len(chunks),
            "characters": len(text),
            "entities": default,
            "custom_requested": labels,
            "custom": custom,
        })
    except Exception:
        delete_document(doc_id)      #do not leave half-saved chunks behind
        os.remove(path)
        raise

    try:
        folder_suggestion = suggest_folders(doc_id, dept)
    except Exception:
        folder_suggestion = None

    return {
        "doc_id": doc_id,
        "filename": filename,
        "uploaded_by": user["name"],
        "characters": len(text),
        "chunks": len(chunks),
        "entities": default,
        "custom_entities": custom,
        "folder_suggestion": folder_suggestion,
        "processing_seconds": round(time.time() - start, 2),
    }


#documents
@app.get("/documents")
def documents(user: dict = Depends(get_current_user)):
    return documents_db.list_for_department(user["department_id"])


@app.delete("/documents/{doc_id}")
def remove_document(doc_id: str, user: dict = Depends(get_current_user)):
    doc = get_document(doc_id, user)
    require_uploader(doc, user)
    delete_document(doc_id)
    for f in glob.glob(os.path.join("uploads", f"{doc_id}_*")):
        os.remove(f)
    documents_db.delete(doc_id)
    return {"deleted": doc_id}


#entities
@app.get("/documents/{doc_id}/entities")
def document_entities(doc_id: str, user: dict = Depends(get_current_user)):
    doc = get_document(doc_id, user)
    return {
        "doc_id": doc_id,
        "filename": doc["filename"],
        "entities": doc.get("entities", {}),
        "custom_requested": doc.get("custom_requested", []),
        "custom": doc.get("custom", {}),
    }


class CustomEntityRequest(BaseModel):
    entities: list[str]          #e.g. ["invoice number", "vessel name"]
    threshold: float = 0.4       #lower = finds more, higher = stricter


@app.post("/documents/{doc_id}/custom-entities")
def custom_entities_endpoint(
    doc_id: str, req: CustomEntityRequest, user: dict = Depends(get_current_user)
):
    doc = get_document(doc_id, user)          #any member of the department may extract
    chunks = get_chunks(doc_id)
    if not chunks:
        raise HTTPException(404, "Document not found.")

    start = time.time()
    result = extract_custom_entities(chunks, req.entities, req.threshold)

    #only the uploader's extractions are saved on the document.
    saved = doc.get("uploaded_by") == user["uid"]
    if saved:
        merged = {**doc.get("custom", {}), **result}
        requested = sorted(set(doc.get("custom_requested", [])) | set(req.entities))
        documents_db.update(doc_id, {"custom": merged, "custom_requested": requested})
    return {
        "doc_id": doc_id,
        "requested": req.entities,
        "results": result,
        "saved": saved,
        "seconds": round(time.time() - start, 2),
    }


#search & chat
@app.get("/search")
def semantic_search(q: str, k: int = 5, user: dict = Depends(get_current_user)):
    start = time.time()
    results = search(q, user["department_id"], k)
    return {
        "query": q,
        "search_seconds": round(time.time() - start, 3),
        "results": results,
    }


class ChatRequest(BaseModel):
    question: str
    doc_id: str | None = None     #search one document only
    folder: str | None = None     #or search one folder only
    k: int = 5                    #how many chunks to read


@app.post("/chat")
def chat(req: ChatRequest, user: dict = Depends(get_current_user)):
    question = req.question.strip()
    if not question:
        raise HTTPException(400, "Please type a question.")

    doc_ids = None
    if req.doc_id:
        get_document(req.doc_id, user)      #must be a document of this department
        doc_ids = [req.doc_id]
    elif req.folder:
        try:
            get_folder(user["department_id"], req.folder)
        except LookupError as e:
            raise HTTPException(404, str(e))
        doc_ids = documents_in_folder(user["department_id"], req.folder)

    start = time.time()
    try:
        result = answer_question(question, user["department_id"], doc_ids, req.k)
    except RuntimeError as e:
        raise HTTPException(503, str(e))
    result["seconds"] = round(time.time() - start, 2)
    return result


#folders (set per department)
class FolderRequest(BaseModel):
    name: str
    description: str = ""
    keywords: list[str] = []


class FolderUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    keywords: list[str] | None = None


class AssignRequest(BaseModel):
    folder: str


@app.post("/folders")
def create_folder(req: FolderRequest, user: dict = Depends(get_current_user)):
    try:
        return add_folder(user["department_id"], req.name, req.description, req.keywords)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/folders")
def folders(user: dict = Depends(get_current_user)):
    return list_folders(user["department_id"])


@app.put("/folders/{name}")
def edit_folder(name: str, req: FolderUpdate, user: dict = Depends(get_current_user)):
    try:
        return update_folder(user["department_id"], name, req.name, req.description, req.keywords)
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.delete("/folders/{name}")
def remove_folder(name: str, user: dict = Depends(get_current_user)):
    if not delete_folder(user["department_id"], name):
        raise HTTPException(404, "Folder not found.")
    return {"deleted": name}


@app.get("/folders/{name}/documents")
def folder_documents(name: str, user: dict = Depends(get_current_user)):
    ids = set(documents_in_folder(user["department_id"], name))
    return [d for d in documents_db.list_for_department(user["department_id"]) if d["doc_id"] in ids]


@app.post("/documents/{doc_id}/suggest-folder")
def suggest(doc_id: str, user: dict = Depends(get_current_user)):
    """Suggestion only. Nothing is filed until the uploader confirms."""
    get_document(doc_id, user)
    try:
        return suggest_folders(doc_id, user["department_id"])
    except LookupError as e:
        raise HTTPException(404, str(e))


@app.post("/documents/{doc_id}/folder")
def confirm_folder(doc_id: str, req: AssignRequest, user: dict = Depends(get_current_user)):
    doc = get_document(doc_id, user)
    require_uploader(doc, user)
    try:
        folder = assign(user["department_id"], doc_id, req.folder)
    except LookupError as e:
        raise HTTPException(404, str(e))
    return {"doc_id": doc_id, "folder": folder}


@app.get("/documents/{doc_id}/folder")
def document_folder(doc_id: str, user: dict = Depends(get_current_user)):
    doc = get_document(doc_id, user)
    return {"doc_id": doc_id, "folder": doc.get("folder")}