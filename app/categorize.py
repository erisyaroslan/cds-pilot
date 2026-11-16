import hashlib

import numpy as np
from firebase_admin import firestore
from google.api_core.exceptions import AlreadyExists

from app import documents_db
from app.firebase_client import get_db
from app.vectorstore import collection, model

MIN_SCORE = 0.25      #below this, no folder is suggested 
TOP_CHUNKS = 3        #a folder is scored on the document's best matching chunks
MIN_DESCRIPTION = 10  #a folder needs a real description, because suggestions depend on it


#storage layout
#one folder set per department
#the folder name a document is filed under
def _norm(name: str) -> str:
    return " ".join(name.lower().replace("&", " and ").split())


def _folder_id(name: str) -> str:
    return hashlib.sha1(_norm(name).encode("utf-8")).hexdigest()[:20]


def _folders_col(department_id: str):
    return get_db().collection("departments").document(department_id).collection("folders")


def _public(record: dict) -> dict:
    return {
        "name": record["name"],
        "description": record.get("description", ""),
        "keywords": record.get("keywords", []),
    }


def _check_description(description: str) -> str:
    description = description.strip()
    if len(description) < MIN_DESCRIPTION:
        raise ValueError(
            "Please describe what this folder holds (for example: "
            "'Invoices, receipts and payment records'). Suggestions depend on it."
        )
    return description


def _clean_keywords(keywords) -> list[str]:
    return [k.strip() for k in (keywords or []) if k.strip()]


#folders
def list_folders(department_id: str) -> list[dict]:
    items = [_public(s.to_dict()) for s in _folders_col(department_id).stream()]
    return sorted(items, key=lambda f: f["name"].lower())


def get_folder(department_id: str, name: str) -> dict:
    snap = _folders_col(department_id).document(_folder_id(name)).get()
    if not snap.exists:
        raise LookupError("Folder not found.")
    return _public(snap.to_dict())


def add_folder(
    department_id: str, name: str, description: str = "", keywords: list[str] | None = None
) -> dict:
    name = name.strip()
    if not name:
        raise ValueError("Folder name cannot be empty.")
    folder = {
        "name": name,
        "description": _check_description(description),
        "keywords": _clean_keywords(keywords),
    }
    try:
        _folders_col(department_id).document(_folder_id(name)).create(
            {**folder, "created_at": firestore.SERVER_TIMESTAMP}
        )
    except AlreadyExists:
        raise ValueError("A folder with this name already exists.")
    return folder


def update_folder(
    department_id: str,
    name: str,
    new_name: str | None = None,
    description: str | None = None,
    keywords: list[str] | None = None,
) -> dict:
    col = _folders_col(department_id)
    old_ref = col.document(_folder_id(name))
    snap = old_ref.get()
    if not snap.exists:
        raise LookupError("Folder not found.")
    current = snap.to_dict()
    old_name = current["name"]

    changes = {}
    if new_name is not None:
        new_name = new_name.strip()
        if not new_name:
            raise ValueError("Folder name cannot be empty.")
        changes["name"] = new_name
    if description is not None:
        changes["description"] = _check_description(description)
    if keywords is not None:
        changes["keywords"] = _clean_keywords(keywords)
    updated = {**current, **changes}

    new_ref = col.document(_folder_id(updated["name"]))
    if new_ref.id == old_ref.id:                 #same folder 
        if changes:
            old_ref.update(changes)
    else:                                        #real rename: the id changes, so move the record
        if new_ref.get().exists:
            raise ValueError("A folder with this name already exists.")
        batch = get_db().batch()
        batch.create(new_ref, updated)
        batch.delete(old_ref)
        batch.commit()

    if updated["name"] != old_name:
        documents_db.retag_folder(department_id, old_name, updated["name"])
    return _public(updated)


def delete_folder(department_id: str, name: str) -> bool:
    ref = _folders_col(department_id).document(_folder_id(name))
    snap = ref.get()
    if not snap.exists:
        return False
    ref.delete()
    documents_db.retag_folder(department_id, snap.to_dict()["name"], None)   # un-file its documents
    return True


#suggestions
def suggest_folders(doc_id: str, department_id: str, top_k: int = 3) -> dict:
    folders = list_folders(department_id)
    if not folders:
        return {"suggested": None, "suggestions": [], "note": "No folders defined yet."}

    res = collection.get(where={"doc_id": doc_id}, include=["embeddings", "documents"])
    embeddings = res["embeddings"]
    if embeddings is None or len(embeddings) == 0:
        raise LookupError("Document not found.")

    chunks = np.array(embeddings, dtype=float)
    chunks /= np.linalg.norm(chunks, axis=1, keepdims=True) + 1e-12

    folder_text = [f"{f['name']}. {f['description']}".strip() for f in folders]
    folder_vecs = np.array(model.encode(folder_text, normalize_embeddings=True), dtype=float)

    sims = chunks @ folder_vecs.T                         #chunks x folders
    k = min(TOP_CHUNKS, sims.shape[0])
    scores = np.sort(sims, axis=0)[-k:].mean(axis=0)      #mean of the best k chunks

    text = " ".join(res["documents"]).lower()
    ranked = []
    for folder, base in zip(folders, scores):
        matched = [kw for kw in folder["keywords"] if kw.lower() in text]
        boost = min(0.15, 0.05 * len(matched))
        ranked.append({
            "folder": folder["name"],
            "score": round(float(base) + boost, 3),
            "similarity": round(float(base), 3),
            "matched_keywords": matched,
        })
    ranked.sort(key=lambda r: r["score"], reverse=True)

    best = ranked[0]
    suggested = best["folder"] if best["score"] >= MIN_SCORE else None
    return {
        "suggested": suggested,
        "suggestions": ranked[:top_k],
        "note": None if suggested else "No folder matched well. Choose one manually.",
    }


#filing
def assign(department_id: str, doc_id: str, folder_name: str) -> str:
    try:
        folder = get_folder(department_id, folder_name)
    except LookupError:
        names = ", ".join(repr(f["name"]) for f in list_folders(department_id)) or "none created yet"
        raise LookupError(f"Folder not found: you sent {folder_name!r}. Available: {names}")
    doc = documents_db.get(doc_id)
    if doc is None or doc.get("department_id") != department_id:
        raise LookupError("Document not found.")
    documents_db.update(doc_id, {"folder": folder["name"]})
    return folder["name"]


def documents_in_folder(department_id: str, folder_name: str) -> list[str]:
    try:
        folder = get_folder(department_id, folder_name)
    except LookupError:
        return []
    return documents_db.ids_in_folder(department_id, folder["name"])