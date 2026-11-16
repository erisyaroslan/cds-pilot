from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.firebase_client import get_db

BIG_FIELDS = ("entities", "custom", "custom_requested")   #left out of list results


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
    return [s.id for s in _filed_under(department_id, folder_name).stream()]


def retag_folder(department_id: str, old_name: str, new_name) -> int:
    snaps = list(_filed_under(department_id, old_name).stream())
    db = get_db()
    for i in range(0, len(snaps), BATCH_LIMIT):
        batch = db.batch()
        for s in snaps[i:i + BATCH_LIMIT]:
            batch.update(s.reference, {"folder": new_name})
        batch.commit()
    return len(snaps)