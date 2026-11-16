from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.firebase_client import get_db

BIG_FIELDS = ("entities", "custom", "custom_requested")   # left out of list results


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


def list_for_department(department_id: str) -> list[dict]:
    snaps = _col().where(filter=FieldFilter("department_id", "==", department_id)).stream()
    docs = []
    for s in snaps:
        record = {k: v for k, v in s.to_dict().items() if k not in BIG_FIELDS}
        docs.append({"doc_id": s.id, **record})
    return sorted(docs, key=lambda d: str(d.get("uploaded_at", "")), reverse=True)


def find_duplicate(department_id: str, file_hash: str):
    """The same file already uploaded in this department, if any."""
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