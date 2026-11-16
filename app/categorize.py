import json
import os

import numpy as np

from app.vectorstore import collection, model

FOLDERS_FILE = "folders.json"
ASSIGNMENTS_FILE = "assignments.json"
MIN_SCORE = 0.25      # below this, no folder is suggested (tune on your own documents)
TOP_CHUNKS = 3        # a folder is scored on the document's best matching chunks


def _load(path: str, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _save(path: str, data) -> None:
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


#folders
MIN_DESCRIPTION = 10   #a folder needs a real description, because suggestions depend on it


def list_folders() -> list[dict]:
    return _load(FOLDERS_FILE, [])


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


def add_folder(name: str, description: str = "", keywords: list[str] | None = None) -> dict:
    name = name.strip()
    if not name:
        raise ValueError("Folder name cannot be empty.")
    description = _check_description(description)
    folders = list_folders()
    if any(f["name"].lower() == name.lower() for f in folders):
        raise ValueError("A folder with this name already exists.")
    folder = {"name": name, "description": description, "keywords": _clean_keywords(keywords)}
    folders.append(folder)
    _save(FOLDERS_FILE, folders)
    return folder


def update_folder(
    name: str,
    new_name: str | None = None,
    description: str | None = None,
    keywords: list[str] | None = None,
) -> dict:
    """Rename a folder or change its description or keywords. Filed documents follow a rename."""
    folders = list_folders()
    folder = next((f for f in folders if f["name"].lower() == name.strip().lower()), None)
    if folder is None:
        raise LookupError("Folder not found.")
    old_name = folder["name"]

    if new_name is not None:
        new_name = new_name.strip()
        if not new_name:
            raise ValueError("Folder name cannot be empty.")
        if new_name.lower() != old_name.lower() and any(
            f["name"].lower() == new_name.lower() for f in folders
        ):
            raise ValueError("A folder with this name already exists.")
        folder["name"] = new_name
    if description is not None:
        folder["description"] = _check_description(description)
    if keywords is not None:
        folder["keywords"] = _clean_keywords(keywords)
    _save(FOLDERS_FILE, folders)

    if folder["name"] != old_name:
        assignments = _load(ASSIGNMENTS_FILE, {})
        for doc_id, filed in assignments.items():
            if filed.lower() == old_name.lower():
                assignments[doc_id] = folder["name"]
        _save(ASSIGNMENTS_FILE, assignments)
    return folder


def delete_folder(name: str) -> bool:
    folders = list_folders()
    kept = [f for f in folders if f["name"].lower() != name.lower()]
    if len(kept) == len(folders):
        return False
    _save(FOLDERS_FILE, kept)
    assignments = _load(ASSIGNMENTS_FILE, {})
    _save(ASSIGNMENTS_FILE, {d: f for d, f in assignments.items() if f.lower() != name.lower()})
    return True


# ---------- Suggestions ----------
def suggest_folders(doc_id: str, top_k: int = 3) -> dict:
    """Rank folders for a document. Changes nothing: the user must confirm."""
    folders = list_folders()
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

    sims = chunks @ folder_vecs.T                         # chunks x folders
    k = min(TOP_CHUNKS, sims.shape[0])
    scores = np.sort(sims, axis=0)[-k:].mean(axis=0)      # mean of the best k chunks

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


#confirmed assignments
def _norm(name: str) -> str:
    """Compare names ignoring case, extra spaces and '&' vs 'and'."""
    return " ".join(name.lower().replace("&", " and ").split())


def assign(doc_id: str, folder_name: str) -> str:
    folders = list_folders()
    folder = next((f for f in folders if _norm(f["name"]) == _norm(folder_name)), None)
    if folder is None:
        names = ", ".join(repr(f["name"]) for f in folders) or "none created yet"
        raise LookupError(f"Folder not found: you sent {folder_name!r}. Available: {names}")
    if not collection.get(where={"doc_id": doc_id}, limit=1)["ids"]:
        raise LookupError("Document not found.")
    assignments = _load(ASSIGNMENTS_FILE, {})
    assignments[doc_id] = folder["name"]
    _save(ASSIGNMENTS_FILE, assignments)
    return folder["name"]


def get_assignment(doc_id: str):
    return _load(ASSIGNMENTS_FILE, {}).get(doc_id)


def remove_assignment(doc_id: str) -> None:
    assignments = _load(ASSIGNMENTS_FILE, {})
    if assignments.pop(doc_id, None) is not None:
        _save(ASSIGNMENTS_FILE, assignments)


def documents_in_folder(folder_name: str) -> list[str]:
    return [d for d, f in _load(ASSIGNMENTS_FILE, {}).items() if f.lower() == folder_name.lower()]