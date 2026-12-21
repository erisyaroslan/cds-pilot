import asyncio
import base64
import glob
import hashlib
import io
import json
import math
import os
import shutil
import threading
import time
from datetime import datetime, timezone
import uuid
from urllib.parse import quote

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, WebSocket
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

from app import activity_db, chats_db, collab, documents_db, workspace_db
from app.auth_routes import departments as auth_departments
from app.auth_routes import get_current_user
from app.auth_routes import router as auth_router
from app.firebase_client import get_db
from app.categorize import (
    add_folder, assign, delete_folder, documents_in_folder, get_folder,
    list_folders, suggest_folders, update_folder,
)
from app.chunking import chunk_text
from app.extract import SUPPORTED, extract_text
from app.html_docx import html_to_docx
from app.ner import extract_custom_entities, extract_entities
from app.llm import warm_up
from app.rag import answer_question, stream_answer
from app.vectorstore import add_document, delete_document, get_chunks, search, set_deleted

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
warm_up()   #load the chat model now rather than on the first question
MAX_UPLOAD_MB = 20
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
MAX_CUSTOM_LABELS = 10


#helpers
def _parse_labels(raw: str) -> list[str]:
    return [label.strip() for label in raw.split(",") if label.strip()]


def get_document(doc_id: str, user: dict, in_bin: bool = False) -> dict:
    """A document of the user's department. Recycle-bin documents only when in_bin is True."""
    doc = documents_db.get(doc_id)
    if doc is None or doc.get("department_id") != user["department_id"]:
        raise HTTPException(404, "Document not found.")
    if documents_db.is_deleted(doc) != in_bin:
        raise HTTPException(
            404, "This document is in the recycle bin." if not in_bin else "This document is not in the recycle bin."
        )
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
        in_bin = documents_db.is_deleted(existing)
        raise HTTPException(409, {
            "message": "This file is in your department's recycle bin. Restore it instead of uploading it again."
            if in_bin else "This file is already in your department's documents.",
            "in_recycle_bin": in_bin,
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
    activity_db.log(dept, user, "uploaded", doc_id=doc_id, filename=filename)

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
        "custom_requested": labels,
        "custom_entities": custom,
        "folder_suggestion": folder_suggestion,
        "processing_seconds": round(time.time() - start, 2),
    }


#documents
@app.get("/documents")
def documents(user: dict = Depends(get_current_user)):
    return documents_db.list_for_department(user["department_id"])


@app.get("/documents/{doc_id}")
def document_detail(doc_id: str, user: dict = Depends(get_current_user)):
    """One document with the entities saved when it was uploaded."""
    doc = get_document(doc_id, user)
    access = _record_access(doc, user, "viewed")
    return {
        "doc_id": doc_id,
        "filename": doc["filename"],
        "folder": doc.get("folder"),
        "uploaded_by_name": doc.get("uploaded_by_name"),
        "uploaded_at": doc.get("uploaded_at"),
        "entities": doc.get("entities", {}),
        "custom_requested": doc.get("custom_requested", []),
        "custom": doc.get("custom", {}),
        "can_edit": doc.get("uploaded_by") == user["uid"],
        "last_access": access["last_access"],
        "recent_access": access["recent_access"],
    }


def _record_access(doc: dict, user: dict, action: str) -> dict:
    """Access history must never stop someone from reading a document."""
    try:
        return documents_db.record_access(doc, user, action)
    except Exception as e:
        print(f"[access] could not record {action} of {doc.get('doc_id')}: {e}")
        return {"last_access": doc.get("last_access"), "recent_access": doc.get("recent_access") or []}


@app.delete("/documents/{doc_id}")
def remove_document(doc_id: str, user: dict = Depends(get_current_user)):
    """Move a document to the recycle bin; it can be restored for RETENTION_DAYS days."""
    doc = get_document(doc_id, user)
    require_uploader(doc, user)
    documents_db.move_to_bin(doc_id, user)
    set_deleted(doc_id, True)
    activity_db.log(user["department_id"], user, "moved_to_bin", doc_id=doc_id, filename=doc["filename"])
    return {"deleted": doc_id, "recoverable_days": documents_db.RETENTION_DAYS}


#recycle bin
def _destroy(doc_id: str) -> None:
    """Delete a document for good: search chunks, stored file and record."""
    delete_document(doc_id)
    for f in glob.glob(os.path.join("uploads", f"{doc_id}_*")):
        os.remove(f)
    documents_db.delete(doc_id)


def purge_expired() -> int:
    """Permanently delete documents that have been in the recycle bin too long."""
    ids = documents_db.expired_ids()
    for doc_id in ids:
        try:
            doc = documents_db.get(doc_id) or {}
            _destroy(doc_id)
            if doc.get("department_id"):
                activity_db.log(doc["department_id"], None, "auto_deleted", filename=doc.get("filename"))
        except Exception as e:   #one bad document must not stop the rest
            print(f"[recycle bin] could not purge {doc_id}: {e}")
    return len(ids)


def _purge_loop() -> None:
    while True:
        try:
            purge_expired()
        except Exception as e:
            print(f"[recycle bin] purge failed: {e}")
        time.sleep(6 * 60 * 60)   #every 6 hours


threading.Thread(target=_purge_loop, daemon=True).start()


@app.get("/recycle-bin")
def recycle_bin(user: dict = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    items = []
    for doc in documents_db.list_deleted(user["department_id"]):
        purge_at = documents_db.purge_date(doc)
        if purge_at <= now:
            continue   #expired: removed by the next purge
        items.append({
            "doc_id": doc["doc_id"],
            "filename": doc.get("filename"),
            "folder": doc.get("folder"),
            "uploaded_by_name": doc.get("uploaded_by_name"),
            "deleted_by_name": doc.get("deleted_by_name"),
            "deleted_at": doc["deleted_at"].isoformat(),
            "purge_at": purge_at.isoformat(),
            "days_left": max(1, math.ceil((purge_at - now).total_seconds() / 86400)),
            "can_edit": doc.get("uploaded_by") == user["uid"],
        })
    return {"retention_days": documents_db.RETENTION_DAYS, "items": items}


@app.post("/recycle-bin/{doc_id}/restore")
def restore_document(doc_id: str, user: dict = Depends(get_current_user)):
    doc = get_document(doc_id, user, in_bin=True)
    require_uploader(doc, user)
    folder = doc.get("folder")
    if folder:
        try:
            get_folder(user["department_id"], folder)
        except LookupError:
            folder = None   #its folder was removed meanwhile: restore it as unfiled
    documents_db.restore(doc_id, folder)
    set_deleted(doc_id, False)
    activity_db.log(user["department_id"], user, "restored", doc_id=doc_id, filename=doc["filename"], folder=folder)
    return {"restored": doc_id, "folder": folder}


@app.delete("/recycle-bin/{doc_id}")
def delete_forever(doc_id: str, user: dict = Depends(get_current_user)):
    doc = get_document(doc_id, user, in_bin=True)
    require_uploader(doc, user)
    _destroy(doc_id)
    activity_db.log(user["department_id"], user, "deleted_forever", filename=doc["filename"])
    return {"deleted": doc_id}


#original file
MEDIA_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "txt": "text/plain; charset=utf-8",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "tiff": "image/tiff",
}


@app.get("/documents/{doc_id}/file")
def document_file(doc_id: str, download: bool = False, user: dict = Depends(get_current_user)):
    """Serve the uploaded file. Browsers cannot show TIFF, so for viewing it is
    turned into a PDF (all pages kept). Use ?download=true for the original bytes."""
    doc = get_document(doc_id, user)
    filename = doc["filename"]
    path = os.path.join("uploads", f"{doc_id}_{filename}")
    if not os.path.isfile(path):
        raise HTTPException(404, "The original file is no longer stored on the server.")
    _record_access(doc, user, "downloaded" if download else "opened")

    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    disposition = "attachment" if download else "inline"

    if ext == "tiff" and not download:
        from PIL import Image, ImageSequence
        buf = io.BytesIO()
        with Image.open(path) as img:
            pages = [p.convert("RGB") for p in ImageSequence.Iterator(img)]
        pages[0].save(buf, format="PDF", save_all=True, append_images=pages[1:])
        name = filename.rsplit(".", 1)[0] + ".pdf"
        return Response(
            buf.getvalue(),
            media_type="application/pdf",
            headers={"Content-Disposition": f"inline; filename*=UTF-8''{quote(name)}"},
        )

    return FileResponse(
        path,
        media_type=MEDIA_TYPES.get(ext, "application/octet-stream"),
        filename=filename,
        content_disposition_type=disposition,
    )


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
    labels = list(dict.fromkeys(l.strip() for l in req.entities if l.strip()))
    if not labels:
        raise HTTPException(400, "Enter at least one entity to look for.")
    if len(labels) > MAX_CUSTOM_LABELS:
        raise HTTPException(400, f"You can look for up to {MAX_CUSTOM_LABELS} entities at a time.")
    if any(len(l) > 60 for l in labels):
        raise HTTPException(400, "Entity names must be 60 characters or fewer.")

    chunks = get_chunks(doc_id)
    if not chunks:
        raise HTTPException(404, "This document's text is not available for extraction.")

    start = time.time()
    result = extract_custom_entities(chunks, labels, req.threshold)

    #only the uploader's extractions are saved on the document.
    saved = doc.get("uploaded_by") == user["uid"]
    if saved:
        merged = dict(doc.get("custom", {}))
        for label in labels:                  #a re-run replaces that label's old values
            if result.get(label):
                merged[label] = result[label]
            else:
                merged.pop(label, None)
        requested = list(dict.fromkeys([*doc.get("custom_requested", []), *labels]))
        documents_db.update(doc_id, {"custom": merged, "custom_requested": requested})
        activity_db.log(
            user["department_id"], user, "custom_extracted",
            doc_id=doc_id, filename=doc["filename"], labels=labels,
        )
    return {
        "doc_id": doc_id,
        "requested": labels,
        "results": result,
        "saved": saved,
        "seconds": round(time.time() - start, 2),
    }


@app.delete("/documents/{doc_id}/custom-entities")
def remove_custom_entity(doc_id: str, label: str, user: dict = Depends(get_current_user)):
    doc = get_document(doc_id, user)
    require_uploader(doc, user)
    custom = {k: v for k, v in doc.get("custom", {}).items() if k != label}
    requested = [l for l in doc.get("custom_requested", []) if l != label]
    documents_db.update(doc_id, {"custom": custom, "custom_requested": requested})
    activity_db.log(
        user["department_id"], user, "custom_removed", doc_id=doc_id, filename=doc["filename"], labels=[label]
    )
    return {"doc_id": doc_id, "custom": custom, "custom_requested": requested}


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
    conversation_id: str | None = None   #continue a saved conversation (stream only)


@app.post("/chat")
def chat(req: ChatRequest, user: dict = Depends(get_current_user)):
    question = req.question.strip()
    if not question:
        raise HTTPException(400, "Please type a question.")

    doc_ids = _chat_scope(req, user)
    start = time.time()
    try:
        result = answer_question(question, user["department_id"], doc_ids, req.k)
    except RuntimeError as e:
        raise HTTPException(503, str(e))
    result["seconds"] = round(time.time() - start, 2)
    return result


@app.post("/chat/stream")
def chat_stream(req: ChatRequest, user: dict = Depends(get_current_user)):
    """Like /chat, but sends the answer as it is written (one JSON object per line)."""
    question = req.question.strip()
    if not question:
        raise HTTPException(400, "Please type a question.")
    doc_ids = _chat_scope(req, user)
    if req.conversation_id and not chats_db.get_for_user(req.conversation_id, user["uid"]):
        raise HTTPException(404, "Conversation not found.")

    def events():
        start = time.time()
        try:
            for event in stream_answer(question, user["department_id"], doc_ids, req.k):
                if event["type"] == "done":
                    event["seconds"] = round(time.time() - start, 2)
                    #save to the user's history; a failed save must not lose the answer
                    try:
                        event["conversation_id"] = chats_db.save_exchange(
                            req.conversation_id, user["uid"], question, event
                        )
                    except Exception:
                        event["conversation_id"] = req.conversation_id
                        event["saved"] = False
                yield json.dumps(event) + "\n"
        except RuntimeError as e:
            yield json.dumps({"type": "error", "detail": str(e)}) + "\n"

    return StreamingResponse(
        events(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


#department activity
@app.get("/activity")
def department_activity(
    limit: int = activity_db.PAGE_SIZE, before: str | None = None, user: dict = Depends(get_current_user)
):
    """Recent work done by people in the user's department, newest first."""
    cursor = None
    if before:
        try:
            cursor = datetime.fromisoformat(before)
        except ValueError:
            raise HTTPException(400, "Invalid 'before' time.")
    items = activity_db.recent(user["department_id"], limit, cursor)
    return {"items": items, "has_more": len(items) == min(max(limit, 1), activity_db.MAX_PAGE_SIZE)}


#chat history (each user sees only their own conversations)
@app.get("/chats")
def list_chats(user: dict = Depends(get_current_user)):
    return chats_db.list_for_user(user["uid"])


@app.get("/chats/{conversation_id}")
def get_chat(conversation_id: str, user: dict = Depends(get_current_user)):
    conversation = chats_db.get_for_user(conversation_id, user["uid"])
    if not conversation:
        raise HTTPException(404, "Conversation not found.")
    return conversation


@app.delete("/chats/{conversation_id}")
def delete_chat(conversation_id: str, user: dict = Depends(get_current_user)):
    if not chats_db.get_for_user(conversation_id, user["uid"]):
        raise HTTPException(404, "Conversation not found.")
    chats_db.delete(conversation_id)
    return {"deleted": conversation_id}


def _chat_scope(req, user: dict):
    """Which documents a question may use: one document, one folder, or all (None)."""
    if req.doc_id:
        get_document(req.doc_id, user)      #must be a document of this department
        return [req.doc_id]
    if req.folder:
        try:
            get_folder(user["department_id"], req.folder)
        except LookupError as e:
            raise HTTPException(404, str(e))
        return documents_in_folder(user["department_id"], req.folder)
    return None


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
        folder = add_folder(user["department_id"], req.name, req.description, req.keywords)
    except ValueError as e:
        raise HTTPException(400, str(e))
    activity_db.log(user["department_id"], user, "folder_created", folder=folder["name"])
    return folder


@app.get("/folders")
def folders(user: dict = Depends(get_current_user)):
    return list_folders(user["department_id"])


@app.put("/folders/{name}")
def edit_folder(name: str, req: FolderUpdate, user: dict = Depends(get_current_user)):
    try:
        folder = update_folder(user["department_id"], name, req.name, req.description, req.keywords)
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    activity_db.log(
        user["department_id"], user, "folder_updated",
        folder=folder["name"], previous_folder=name if folder["name"] != name else None,
    )
    return folder


@app.delete("/folders/{name}")
def remove_folder(name: str, user: dict = Depends(get_current_user)):
    if not delete_folder(user["department_id"], name):
        raise HTTPException(404, "Folder not found.")
    activity_db.log(user["department_id"], user, "folder_deleted", folder=name)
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
    activity_db.log(
        user["department_id"], user, "filed",
        doc_id=doc_id, filename=doc["filename"], folder=folder, previous_folder=doc.get("folder"),
    )
    return {"doc_id": doc_id, "folder": folder}


@app.get("/documents/{doc_id}/folder")
def document_folder(doc_id: str, user: dict = Depends(get_current_user)):
    doc = get_document(doc_id, user)
    return {"doc_id": doc_id, "folder": doc.get("folder")}

#shared workspace: documents written together live, then filed into Documents
class WorkspaceCreate(BaseModel):
    title: str = ""


class WorkspaceRename(BaseModel):
    title: str


class WorkspaceFile(BaseModel):
    html: str
    folder: str | None = None
    content_hash: str | None = None   #lets editors see whether the document changed after filing


_ROLE_RANK = {"view": 0, "edit": 1, "member": 2}
NO_PERMISSION = "You need permission to open this document."


def _workspace_doc(doc_id: str, user: dict, need: str = "view") -> dict:
    """The shared document if the user has at least `need` access:
    view < edit < member (the owning department, who may also share and file)."""
    record = workspace_db.get(doc_id)
    if record is None:
        raise HTTPException(404, "Shared document not found.")
    role = workspace_db.access_role(record, user)
    if role is None:
        raise HTTPException(403, NO_PERMISSION)
    if _ROLE_RANK[role] < _ROLE_RANK[need]:
        raise HTTPException(403, {
            "edit": "You can only view this document.",
            "member": f"Only people in {_department_name(record['department_id'])} can do this.",
        }[need])
    return record


_dept_cache: dict = {"at": 0.0, "names": {}}


def _department_name(department_id: str | None) -> str:
    if time.time() - _dept_cache["at"] > 300:
        try:
            _dept_cache["names"] = {d["id"]: d["name"] for d in auth_departments()}
            _dept_cache["at"] = time.time()
        except Exception:
            pass
    return _dept_cache["names"].get(department_id) or department_id or "another department"


def _workspace_out(record: dict, user: dict) -> dict:
    role = workspace_db.access_role(record, user)
    member = role == "member"
    shared_with = record.get("shared_with") or {}
    filed = None
    if member and record.get("filed_doc_id"):
        doc = documents_db.get(record["filed_doc_id"])
        if doc and doc.get("department_id") == record["department_id"]:
            filed = {
                "doc_id": doc["doc_id"],
                "filename": doc.get("filename"),
                "folder": doc.get("folder"),
                "in_recycle_bin": documents_db.is_deleted(doc),
            }
    return {
        "id": record["id"],
        "title": record.get("title"),
        "created_by_name": record.get("created_by_name"),
        "created_at": record.get("created_at"),
        "updated_at": record.get("updated_at"),
        "updated_by_name": record.get("updated_by_name"),
        "filed_at": record.get("filed_at"),
        "filed_by_name": record.get("filed_by_name"),
        "filed_hash": record.get("filed_hash"),
        "filed": filed,
        "can_delete": member and record.get("created_by") == user["uid"],
        "role": role,
        "can_edit": role in ("member", "edit"),
        "can_share": member,
        "can_file": member,
        "department_name": _department_name(record.get("department_id")),
        "shared_count": len(shared_with),
        "request_count": len(record.get("access_requests") or {}) if member else 0,
        "shared_by_name": None if member else (shared_with.get(user["uid"]) or {}).get("added_by_name"),
    }


@app.get("/workspace")
def workspace_list(user: dict = Depends(get_current_user)):
    return [_workspace_out(r, user) for r in workspace_db.list_for_department(user["department_id"])]


@app.get("/workspace/shared-with-me")
def workspace_shared_with_me(user: dict = Depends(get_current_user)):
    """Documents other departments shared with this user."""
    out = []
    for r in workspace_db.list_shared_with(user["uid"]):
        if workspace_db.access_role(r, user) in ("view", "edit"):
            out.append(_workspace_out(r, user))
    return out


@app.post("/workspace")
def workspace_create(req: WorkspaceCreate, user: dict = Depends(get_current_user)):
    record = workspace_db.create(uuid.uuid4().hex[:10], req.title, user["department_id"], user)
    activity_db.log(user["department_id"], user, "workspace_created", workspace_id=record["id"], title=record["title"])
    return _workspace_out(record, user)


@app.get("/workspace/{doc_id}")
def workspace_detail(doc_id: str, user: dict = Depends(get_current_user)):
    return _workspace_out(_workspace_doc(doc_id, user), user)


@app.patch("/workspace/{doc_id}")
def workspace_rename(doc_id: str, req: WorkspaceRename, user: dict = Depends(get_current_user)):
    _workspace_doc(doc_id, user, "edit")
    title = workspace_db.clean_title(req.title)
    workspace_db.update(doc_id, {"title": title})
    return {"id": doc_id, "title": title}


@app.delete("/workspace/{doc_id}")
async def workspace_delete(doc_id: str, user: dict = Depends(get_current_user)):
    record = await asyncio.to_thread(_workspace_doc, doc_id, user, "member")
    if record.get("created_by") != user["uid"]:
        raise HTTPException(403, "Only the person who created this document can delete it.")
    await collab.close_room(doc_id)
    await asyncio.to_thread(workspace_db.delete, doc_id)
    shutil.rmtree(_image_dir(doc_id), ignore_errors=True)
    activity_db.log(user["department_id"], user, "workspace_deleted", title=record.get("title"))
    return {"deleted": doc_id}


@app.websocket("/workspace/ws/{doc_id}")
async def workspace_socket(ws: WebSocket, doc_id: str, token: str = ""):
    await collab.serve(ws, doc_id, token)


def _safe_filename(title: str) -> str:
    name = "".join(ch for ch in title if ch not in '\\/:*?"<>|').strip().rstrip(".")
    return f"{name[:100] or 'Untitled document'}.docx"


def _file_workspace(record: dict, html: str, folder: str | None, user: dict, content_hash: str | None = None) -> dict:
    """Save the shared document into Documents as a .docx, processed like an upload.
    Filing again updates the same document instead of making a copy."""
    dept = user["department_id"]
    if folder:
        try:
            folder = get_folder(dept, folder)["name"]
        except LookupError:
            raise HTTPException(404, "That folder no longer exists. Pick another folder.")

    data = html_to_docx(html, _image_resolver(record["id"]))
    filename = _safe_filename(record.get("title") or "")

    existing = documents_db.get(record["filed_doc_id"]) if record.get("filed_doc_id") else None
    if existing and (existing.get("department_id") != dept or documents_db.is_deleted(existing)):
        existing = None   #its copy was binned: file a fresh one
    doc_id = existing["doc_id"] if existing else uuid.uuid4().hex[:8]

    tmp = os.path.join("uploads", f"tmp_{uuid.uuid4().hex}.docx")
    with open(tmp, "wb") as out:
        out.write(data)
    try:
        text = extract_text(tmp)
        if not text.strip():
            raise HTTPException(422, "Write something in the document before filing it.")
        chunks = chunk_text(text)
        entities = extract_entities(chunks)
        labels = (existing or {}).get("custom_requested") or []
        custom = extract_custom_entities(chunks, labels) if labels else {}

        delete_document(doc_id)   #replace the search chunks of an earlier filing
        add_document(doc_id, filename, chunks, dept)
    except Exception:
        os.remove(tmp)
        if not existing:
            delete_document(doc_id)
        raise

    for old in glob.glob(os.path.join("uploads", f"{doc_id}_*")):
        os.remove(old)
    os.replace(tmp, os.path.join("uploads", f"{doc_id}_{filename}"))

    fields = {
        "filename": filename,
        "file_hash": hashlib.sha256(data).hexdigest(),
        "chunks": len(chunks),
        "characters": len(text),
        "entities": entities,
        "custom": custom,
        "folder": folder if folder else (existing or {}).get("folder"),
    }
    if existing:
        documents_db.update(doc_id, fields)
    else:
        documents_db.create(doc_id, {
            **fields,
            "department_id": dept,
            "uploaded_by": record.get("created_by"),
            "uploaded_by_name": record.get("created_by_name"),
            "status": "ready",
            "custom_requested": [],
            "source": "workspace",
            "workspace_id": record["id"],
        })

    now = datetime.now(timezone.utc)
    workspace_db.update(record["id"], {
        "filed_doc_id": doc_id,
        "folder": fields["folder"],
        "filed_at": now,
        "filed_by_name": user.get("name"),
        "filed_hash": (content_hash or "")[:64] or None,
    })
    activity_db.log(
        dept, user, "workspace_filed",
        doc_id=doc_id, filename=filename, folder=fields["folder"], updated=bool(existing) or None,
    )
    return {"doc_id": doc_id, "filename": filename, "folder": fields["folder"], "updated": bool(existing)}


@app.post("/workspace/{doc_id}/file")
async def workspace_file(doc_id: str, req: WorkspaceFile, user: dict = Depends(get_current_user)):
    record = await asyncio.to_thread(_workspace_doc, doc_id, user, "member")
    await collab.flush(doc_id)   #save pending edits first so "changed since filing" is accurate
    result = await asyncio.to_thread(_file_workspace, record, req.html, req.folder, user, req.content_hash)
    where = f" in {result['folder']}" if result.get("folder") else ""
    await collab.label_version(doc_id, f"Filed{where}" if not result["updated"] else f"Filed copy updated{where}", user)
    record = await asyncio.to_thread(workspace_db.get, doc_id)
    return {**result, "document": _workspace_out(record, user)}


#images inside shared documents: stored on disk, served only to people with access
WORKSPACE_IMAGES = "workspace_images"
IMAGE_TYPES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp"}
MAX_IMAGE_MB = 5


def _image_dir(doc_id: str) -> str:
    return os.path.join(WORKSPACE_IMAGES, os.path.basename(doc_id))


def _image_resolver(doc_id: str):
    """For the Word converter: /workspace/{id}/images/{name} -> the image's bytes."""
    prefix = f"/workspace/{doc_id}/images/"

    def resolve(src: str) -> bytes | None:
        path = src.split("?", 1)[0]
        if prefix not in path:
            return None
        name = os.path.basename(path.split(prefix, 1)[1])
        full = os.path.join(_image_dir(doc_id), name)
        if not os.path.isfile(full):
            return None
        with open(full, "rb") as f:
            return f.read()

    return resolve


@app.post("/workspace/{doc_id}/images")
def workspace_image_upload(doc_id: str, file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    _workspace_doc(doc_id, user, "edit")
    ext = (file.filename or "").lower().rsplit(".", 1)[-1]
    if ext not in IMAGE_TYPES:
        raise HTTPException(400, "Only PNG, JPG, GIF and WebP images can be added.")
    data = file.file.read(MAX_IMAGE_MB * 1024 * 1024 + 1)
    if len(data) > MAX_IMAGE_MB * 1024 * 1024:
        raise HTTPException(413, f"Images can be up to {MAX_IMAGE_MB} MB.")
    try:
        from PIL import Image
        with Image.open(io.BytesIO(data)) as img:
            img.verify()
    except Exception:
        raise HTTPException(400, "This file is not a readable image.")
    os.makedirs(_image_dir(doc_id), exist_ok=True)
    name = f"{uuid.uuid4().hex}.{ext}"
    with open(os.path.join(_image_dir(doc_id), name), "wb") as out:
        out.write(data)
    return {"src": f"/workspace/{doc_id}/images/{name}"}


@app.get("/workspace/{doc_id}/images/{name}")
def workspace_image(doc_id: str, name: str, user: dict = Depends(get_current_user)):
    _workspace_doc(doc_id, user)
    name = os.path.basename(name)
    path = os.path.join(_image_dir(doc_id), name)
    ext = name.rsplit(".", 1)[-1].lower()
    if ext not in IMAGE_TYPES or not os.path.isfile(path):
        raise HTTPException(404, "Image not found.")
    return FileResponse(path, media_type=IMAGE_TYPES[ext], headers={"Cache-Control": "private, max-age=86400"})


#version history
@app.get("/workspace/{doc_id}/versions")
def workspace_versions(doc_id: str, user: dict = Depends(get_current_user)):
    _workspace_doc(doc_id, user)
    return workspace_db.list_versions(doc_id)


@app.get("/workspace/{doc_id}/versions/{version_id}")
def workspace_version(doc_id: str, version_id: str, user: dict = Depends(get_current_user)):
    _workspace_doc(doc_id, user)
    state = workspace_db.get_version_state(doc_id, version_id)
    if state is None:
        raise HTTPException(404, "Version not found.")
    return {"id": version_id, "state": base64.b64encode(state).decode("ascii")}


class VersionRestored(BaseModel):
    at: str | None = None


@app.post("/workspace/{doc_id}/versions/{version_id}/restored")
async def workspace_version_restored(doc_id: str, version_id: str, req: VersionRestored, user: dict = Depends(get_current_user)):
    """The editor restored this version (the content change itself arrives live); record it in the history."""
    await asyncio.to_thread(_workspace_doc, doc_id, user, "edit")
    label = "Restored an earlier version"
    if req.at:
        try:
            when = datetime.fromisoformat(req.at.replace("Z", "+00:00"))
            label = f"Restored the version from {when.strftime('%d %b %Y, %H:%M')} UTC"
        except ValueError:
            pass
    await asyncio.sleep(1.0)   #let the restored content arrive over the live connection first
    await collab.label_version(doc_id, label, user)
    return {"ok": True}


#download as Word
class WorkspaceExport(BaseModel):
    html: str


@app.post("/workspace/{doc_id}/export")
def workspace_export(doc_id: str, req: WorkspaceExport, user: dict = Depends(get_current_user)):
    record = _workspace_doc(doc_id, user)
    data = html_to_docx(req.html, _image_resolver(doc_id))
    filename = _safe_filename(record.get("title") or "")
    return Response(
        data,
        media_type=MEDIA_TYPES["docx"],
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"},
    )


#sharing with people in other departments, with permission levels (like SharePoint)
class ShareRequest(BaseModel):
    uids: list[str]
    role: str = "edit"


class RoleChange(BaseModel):
    role: str


class AccessRequest(BaseModel):
    role: str = "view"
    message: str = ""


def _check_role(role: str) -> str:
    if role not in workspace_db.ROLES:
        raise HTTPException(400, "Choose Can edit or Can view.")
    return role


def _person(uid: str) -> dict | None:
    snap = get_db().collection("users").document(uid).get()
    if not snap.exists:
        return None
    data = snap.to_dict() or {}
    return {"uid": uid, "name": data.get("name"), "email": data.get("email"), "department_id": data.get("department_id")}


def _person_out(uid: str, entry: dict) -> dict:
    return {
        "uid": uid,
        "name": entry.get("name"),
        "email": entry.get("email"),
        "department_name": _department_name(entry.get("department_id")),
        "role": entry.get("role"),
    }


@app.get("/workspace/{doc_id}/access")
def workspace_access(doc_id: str, user: dict = Depends(get_current_user)):
    """Who can open this document, and who is asking to."""
    record = _workspace_doc(doc_id, user, "member")
    people = [
        {**_person_out(uid, e), "added_by_name": e.get("added_by_name"), "added_at": e.get("added_at")}
        for uid, e in (record.get("shared_with") or {}).items()
    ]
    requests = [
        {**_person_out(uid, e), "message": e.get("message") or "", "at": e.get("at")}
        for uid, e in (record.get("access_requests") or {}).items()
    ]
    people.sort(key=lambda p: (p["name"] or "").lower())
    requests.sort(key=lambda r: r["at"] or "")
    return {
        "department_name": _department_name(record["department_id"]),
        "created_by_name": record.get("created_by_name"),
        "people": people,
        "requests": requests,
    }


@app.get("/workspace/{doc_id}/people")
def workspace_people_search(doc_id: str, q: str = "", user: dict = Depends(get_current_user)):
    """People picker for the Share dialog: anyone registered, matched by name or email."""
    record = _workspace_doc(doc_id, user, "member")
    q = q.strip().lower()
    if len(q) < 2:
        return []
    shared = record.get("shared_with") or {}
    out = []
    for snap in get_db().collection("users").stream():
        data = snap.to_dict() or {}
        name, email = data.get("name") or "", data.get("email") or ""
        if snap.id == user["uid"] or (q not in name.lower() and q not in email.lower()):
            continue
        same = data.get("department_id") == record["department_id"]
        out.append({
            "uid": snap.id,
            "name": name,
            "email": email,
            "department_name": _department_name(data.get("department_id")),
            "access": "department" if same else (shared.get(snap.id) or {}).get("role"),
        })
    out.sort(key=lambda p: (p["access"] is not None, p["name"].lower()))
    return out[:8]


@app.post("/workspace/{doc_id}/access")
async def workspace_share(doc_id: str, req: ShareRequest, user: dict = Depends(get_current_user)):
    role = _check_role(req.role)
    record = await asyncio.to_thread(_workspace_doc, doc_id, user, "member")
    uids = list(dict.fromkeys(req.uids))[:20]
    if not uids:
        raise HTTPException(400, "Add at least one person.")
    added = []
    for uid in uids:
        person = await asyncio.to_thread(_person, uid)
        if person is None:
            raise HTTPException(404, "One of these people no longer has an account.")
        if person["department_id"] == record["department_id"]:
            continue   #already has full access through the department
        await asyncio.to_thread(workspace_db.share, doc_id, person, role, user.get("name"))
        added.append(person)
    if added:
        await collab.refresh_access(doc_id)
        activity_db.log(
            record["department_id"], user, "workspace_shared",
            workspace_id=doc_id, title=record.get("title"), role=role,
            people=[f"{p['name']} ({_department_name(p['department_id'])})" for p in added],
        )
    return await asyncio.to_thread(workspace_access, doc_id, user)


@app.patch("/workspace/{doc_id}/access/{uid}")
async def workspace_change_role(doc_id: str, uid: str, req: RoleChange, user: dict = Depends(get_current_user)):
    role = _check_role(req.role)
    record = await asyncio.to_thread(_workspace_doc, doc_id, user, "member")
    if uid not in (record.get("shared_with") or {}):
        raise HTTPException(404, "This person does not have access.")
    await asyncio.to_thread(workspace_db.set_role, doc_id, uid, role)
    await collab.refresh_access(doc_id)
    return await asyncio.to_thread(workspace_access, doc_id, user)


@app.delete("/workspace/{doc_id}/access/{uid}")
async def workspace_unshare(doc_id: str, uid: str, user: dict = Depends(get_current_user)):
    """Remove someone's access. Guests may also remove themselves ("leave")."""
    leaving = uid == user["uid"]
    record = await asyncio.to_thread(_workspace_doc, doc_id, user, "view" if leaving else "member")
    entry = (record.get("shared_with") or {}).get(uid)
    if entry is None:
        raise HTTPException(404, "This person does not have access.")
    await asyncio.to_thread(workspace_db.unshare, doc_id, uid)
    await collab.refresh_access(doc_id)
    activity_db.log(
        record["department_id"], user, "workspace_unshared",
        workspace_id=doc_id, title=record.get("title"), left=leaving or None,
        people=[f"{entry.get('name')} ({_department_name(entry.get('department_id'))})"],
    )
    return {"ok": True} if leaving else await asyncio.to_thread(workspace_access, doc_id, user)


@app.get("/workspace/{doc_id}/request")
def workspace_my_request(doc_id: str, user: dict = Depends(get_current_user)):
    """For someone without (enough) access: have they already asked?"""
    record = workspace_db.get(doc_id)
    if record is None:
        raise HTTPException(404, "Shared document not found.")
    pending = (record.get("access_requests") or {}).get(user["uid"])
    return {"pending": bool(pending), "role": (pending or {}).get("role"), "at": (pending or {}).get("at")}


@app.post("/workspace/{doc_id}/request")
def workspace_request_access(doc_id: str, req: AccessRequest, user: dict = Depends(get_current_user)):
    role = _check_role(req.role)
    record = workspace_db.get(doc_id)
    if record is None:
        raise HTTPException(404, "Shared document not found.")
    current = workspace_db.access_role(record, user)
    if current == "member" or current == role or (current == "edit" and role == "view"):
        raise HTTPException(400, "You already have this access.")
    workspace_db.add_request(doc_id, user, role, " ".join(req.message.split())[:300])
    return workspace_my_request(doc_id, user)


@app.post("/workspace/{doc_id}/requests/{uid}/approve")
async def workspace_approve_request(doc_id: str, uid: str, req: RoleChange, user: dict = Depends(get_current_user)):
    role = _check_role(req.role)
    record = await asyncio.to_thread(_workspace_doc, doc_id, user, "member")
    if uid not in (record.get("access_requests") or {}):
        raise HTTPException(404, "This request was already handled.")
    person = await asyncio.to_thread(_person, uid)
    if person is None:
        await asyncio.to_thread(workspace_db.remove_request, doc_id, uid)
        raise HTTPException(404, "This person no longer has an account.")
    await asyncio.to_thread(workspace_db.share, doc_id, person, role, user.get("name"))
    await collab.refresh_access(doc_id)
    activity_db.log(
        record["department_id"], user, "workspace_shared",
        workspace_id=doc_id, title=record.get("title"), role=role, approved=True,
        people=[f"{person['name']} ({_department_name(person['department_id'])})"],
    )
    return await asyncio.to_thread(workspace_access, doc_id, user)


@app.delete("/workspace/{doc_id}/requests/{uid}")
def workspace_decline_request(doc_id: str, uid: str, user: dict = Depends(get_current_user)):
    _workspace_doc(doc_id, user, "member")
    workspace_db.remove_request(doc_id, uid)
    return workspace_access(doc_id, user)
