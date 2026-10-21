import glob
import os
import shutil
import time
import uuid

from fastapi import FastAPI, File, HTTPException, UploadFile

from app.chunking import chunk_text
from app.extract import SUPPORTED, extract_text
from app.vectorstore import add_document, delete_document, list_documents, search

app = FastAPI(title="Cognitive Document System - Pilot")
os.makedirs("uploads", exist_ok=True)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/upload")
def upload(file: UploadFile = File(...)):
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

    return {
        "doc_id": doc_id,
        "filename": filename,
        "characters": len(text),
        "chunks": len(chunks),
        "processing_seconds": round(time.time() - start, 2),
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
    return {"deleted": doc_id}