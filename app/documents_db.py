from datetime import datetime, timedelta, timezone

from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.firebase_client import get_db

BIG_FIELDS = ("entities", "custom", "custom_requested", "recent_access")   #left out of list results
RETENTION_DAYS = 30   #documents stay in the recycle bin this long, then are deleted for good
ACCESS_HISTORY = 10   #how many recent viewers to remember per document
ACCESS_REPEAT_SECONDS = 60   #the same person repeating the same action this soon is not recorded again


def _col():
    return get_db().collection("documents")


def create(doc_id: str, record: dict) -> None:
    _col().document(doc_id).set({**record, "uploaded_at": firestore.SERVER_TIMESTAMP})


def get(doc_id: str):
    snap = _col().document(doc_id).get()
    if not snap.exists:
        return None
    return {"doc_id": snap.id, **snap.to_dict()}


def update(doc_id: str, fields: dict) -> None:
    _col().document(doc_id).update(fields)


def delete(doc_id: str) -> None:
    _col().document(doc_id).delete()


#access history
def record_access(doc: dict, user: dict, action: str) -> dict:
    """Remember who last viewed or opened a document. Keeps each person's latest access.

    action: "viewed" (details page), "opened" (file shown) or "downloaded".
    Returns the document's access fields as they are after this access.
    """
    now = datetime.now(timezone.utc)
    recent = doc.get("recent_access") or []
    entry = {"uid": user["uid"], "name": user.get("name") or "Unknown", "action": action, "at": now}

    latest = recent[0] if recent else None
    if (
        latest
        and latest.get("uid") == user["uid"]
        and latest.get("action") == action
        and (now - latest["at"]).total_seconds() < ACCESS_REPEAT_SECONDS
    ):
        return {"last_access": latest, "recent_access": recent}   #e.g. a page refresh

    recent = [entry] + [e for e in recent if e.get("uid") != user["uid"]][: ACCESS_HISTORY - 1]
    _col().document(doc["doc_id"]).update({"last_access": entry, "recent_access": recent})
    return {"last_access": entry, "recent_access": recent}


def is_deleted(doc: dict) -> bool:
    return bool(doc.get("deleted_at"))


def _department_docs(department_id: str) -> list[dict]:
    snaps = _col().where(filter=FieldFilter("department_id", "==", department_id)).stream()
    docs = []
    for s in snaps:
        record = {k: v for k, v in s.to_dict().items() if k not in BIG_FIELDS}
        docs.append({"doc_id": s.id, **record})
    return docs


def list_for_department(department_id: str) -> list[dict]:
    """Active documents (not in the recycle bin), newest first."""
    docs = [d for d in _department_docs(department_id) if not is_deleted(d)]
    return sorted(docs, key=lambda d: str(d.get("uploaded_at", "")), reverse=True)


#recycle bin
def purge_date(doc: dict):
    return doc["deleted_at"] + timedelta(days=RETENTION_DAYS)


def list_deleted(department_id: str) -> list[dict]:
    """Documents in the recycle bin, most recently deleted first."""
    docs = [d for d in _department_docs(department_id) if is_deleted(d)]
    return sorted(docs, key=lambda d: d["deleted_at"], reverse=True)


def move_to_bin(doc_id: str, user: dict) -> None:
    _col().document(doc_id).update({
        "deleted_at": firestore.SERVER_TIMESTAMP,
        "deleted_by": user["uid"],
        "deleted_by_name": user.get("name"),
    })


def restore(doc_id: str, folder) -> None:
    _col().document(doc_id).update({
        "deleted_at": firestore.DELETE_FIELD,
        "deleted_by": firestore.DELETE_FIELD,
        "deleted_by_name": firestore.DELETE_FIELD,
        "folder": folder,
    })


def expired_ids() -> list[str]:
    """Documents that have been in the recycle bin longer than the retention period."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=RETENTION_DAYS)
    return [s.id for s in _col().where(filter=FieldFilter("deleted_at", "<", cutoff)).stream()]


def find_duplicate(department_id: str, file_hash: str):
    snaps = (
        _col()
        .where(filter=FieldFilter("department_id", "==", department_id))
        .where(filter=FieldFilter("file_hash", "==", file_hash))
        .limit(1)
        .stream()
    )
    for s in snaps:
        return {"doc_id": s.id, **s.to_dict()}
    return None


#filing folder
BATCH_LIMIT = 400   #firestore allows 500 writes per batch


def _filed_under(department_id: str, folder_name: str):
    return (
        _col()
        .where(filter=FieldFilter("department_id", "==", department_id))
        .where(filter=FieldFilter("folder", "==", folder_name))
    )


def ids_in_folder(department_id: str, folder_name: str) -> list[str]:
    """Active documents in a folder (recycle bin excluded)."""
    return [s.id for s in _filed_under(department_id, folder_name).stream() if not s.to_dict().get("deleted_at")]


def retag_folder(department_id: str, old_name: str, new_name) -> int:
    snaps = list(_filed_under(department_id, old_name).stream())
    db = get_db()
    for i in range(0, len(snaps), BATCH_LIMIT):
        batch = db.batch()
        for s in snaps[i:i + BATCH_LIMIT]:
            batch.update(s.reference, {"folder": new_name})
        batch.commit()
    return len(snaps)