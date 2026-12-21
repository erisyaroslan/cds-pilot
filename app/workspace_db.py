"""Shared workspace: documents a department writes together in the browser.

workspace_docs/{id}    the document's details (title, who created and last edited it,
                       where its filed copy is)
workspace_states/{id}  the live content as a Yjs update, kept apart so listing
                       documents never downloads their content
"""
from datetime import datetime, timezone

from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.firebase_client import get_db

MAX_TITLE = 120
MAX_STATE_BYTES = 900 * 1024   #Firestore documents are limited to 1 MiB


def _docs():
    return get_db().collection("workspace_docs")


def _states():
    return get_db().collection("workspace_states")


def clean_title(title: str) -> str:
    title = " ".join((title or "").split())[:MAX_TITLE]
    return title or "Untitled document"


def _out(snap) -> dict:
    data = snap.to_dict() or {}
    for key in ("created_at", "updated_at", "filed_at"):
        if isinstance(data.get(key), datetime):
            data[key] = data[key].isoformat()
    return {"id": snap.id, **data}


def create(doc_id: str, title: str, department_id: str, user: dict) -> dict:
    now = datetime.now(timezone.utc)
    record = {
        "title": clean_title(title),
        "department_id": department_id,
        "created_by": user["uid"],
        "created_by_name": user.get("name") or "Unknown",
        "created_at": now,
        "updated_at": now,
        "updated_by_name": user.get("name") or "Unknown",
        "filed_doc_id": None,
        "folder": None,
        "filed_at": None,
        "filed_by_name": None,
    }
    _docs().document(doc_id).set(record)
    return _out(_docs().document(doc_id).get())


def get(doc_id: str) -> dict | None:
    snap = _docs().document(doc_id).get()
    return _out(snap) if snap.exists else None


def list_for_department(department_id: str) -> list[dict]:
    snaps = _docs().where(filter=FieldFilter("department_id", "==", department_id)).stream()
    items = [_out(s) for s in snaps]
    items.sort(key=lambda d: d.get("updated_at") or "", reverse=True)
    return items


def update(doc_id: str, fields: dict) -> None:
    _docs().document(doc_id).update(fields)


#sharing with people outside the owning department (like SharePoint's "Share")
#  shared_with      {uid: {role, name, email, department_id, added_by_name, added_at}}
#  shared_uids      [uid, ...] so "Shared with me" can be queried
#  access_requests  {uid: {role, name, email, department_id, message, at}}
ROLES = ("view", "edit")


def access_role(record: dict, user: dict) -> str | None:
    """'member' (owning department: full access), 'edit', 'view', or None (no access)."""
    if record.get("department_id") == user.get("department_id"):
        return "member"
    share = (record.get("shared_with") or {}).get(user.get("uid")) or {}
    return share.get("role") if share.get("role") in ROLES else None


def list_shared_with(uid: str) -> list[dict]:
    snaps = _docs().where(filter=FieldFilter("shared_uids", "array_contains", uid)).stream()
    items = [_out(s) for s in snaps]
    items.sort(key=lambda d: d.get("updated_at") or "", reverse=True)
    return items


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def share(doc_id: str, person: dict, role: str, by_name: str | None) -> None:
    """Give a person access (or change their role). Also clears their pending request."""
    uid = person["uid"]
    _docs().document(doc_id).update({
        f"shared_with.{uid}": {
            "role": role,
            "name": person.get("name") or "Unknown",
            "email": person.get("email"),
            "department_id": person.get("department_id"),
            "added_by_name": by_name,
            "added_at": _now_iso(),
        },
        "shared_uids": firestore.ArrayUnion([uid]),
        f"access_requests.{uid}": firestore.DELETE_FIELD,
    })


def set_role(doc_id: str, uid: str, role: str) -> None:
    _docs().document(doc_id).update({f"shared_with.{uid}.role": role})


def unshare(doc_id: str, uid: str) -> None:
    _docs().document(doc_id).update({
        f"shared_with.{uid}": firestore.DELETE_FIELD,
        "shared_uids": firestore.ArrayRemove([uid]),
    })


def add_request(doc_id: str, person: dict, role: str, message: str) -> None:
    _docs().document(doc_id).update({
        f"access_requests.{person['uid']}": {
            "role": role,
            "name": person.get("name") or "Unknown",
            "email": person.get("email"),
            "department_id": person.get("department_id"),
            "message": message,
            "at": _now_iso(),
        },
    })


def remove_request(doc_id: str, uid: str) -> None:
    _docs().document(doc_id).update({f"access_requests.{uid}": firestore.DELETE_FIELD})


def delete(doc_id: str) -> None:
    delete_versions(doc_id)
    _states().document(doc_id).delete()
    _docs().document(doc_id).delete()


#live content
def load_state(doc_id: str) -> bytes | None:
    snap = _states().document(doc_id).get()
    if not snap.exists:
        return None
    return (snap.to_dict() or {}).get("state")


def save_state(doc_id: str, state: bytes, editor_name: str | None) -> None:
    if len(state) > MAX_STATE_BYTES:
        raise ValueError("This document is too large to save. Split it into smaller documents.")
    _states().document(doc_id).set({"state": state, "saved_at": firestore.SERVER_TIMESTAMP})
    fields = {"updated_at": datetime.now(timezone.utc)}
    if editor_name:
        fields["updated_by_name"] = editor_name
    _docs().document(doc_id).update(fields)


#version history: snapshots of the content under workspace_docs/{id}/versions
MAX_VERSIONS = 50


def _versions(doc_id: str):
    return _docs().document(doc_id).collection("versions")


def add_version(doc_id: str, state: bytes, editors: list[str], label: str | None = None) -> None:
    if len(state) > MAX_STATE_BYTES:
        return   #too large to keep a copy of
    _versions(doc_id).add({
        "at": datetime.now(timezone.utc),
        "editors": sorted(set(e for e in editors if e)),
        "label": label,
        "state": state,
        "size": len(state),
    })
    #keep only the newest MAX_VERSIONS
    old = (
        _versions(doc_id).order_by("at", direction=firestore.Query.DESCENDING)
        .offset(MAX_VERSIONS).select([]).stream()
    )
    for snap in old:
        snap.reference.delete()


def last_version_time(doc_id: str) -> datetime | None:
    snaps = list(
        _versions(doc_id).order_by("at", direction=firestore.Query.DESCENDING).limit(1).select(["at"]).stream()
    )
    return snaps[0].to_dict().get("at") if snaps else None


def list_versions(doc_id: str) -> list[dict]:
    snaps = (
        _versions(doc_id).order_by("at", direction=firestore.Query.DESCENDING)
        .select(["at", "editors", "label"]).stream()
    )
    out = []
    for s in snaps:
        data = s.to_dict()
        out.append({
            "id": s.id,
            "at": data["at"].isoformat() if isinstance(data.get("at"), datetime) else None,
            "editors": data.get("editors") or [],
            "label": data.get("label"),
        })
    return out


def get_version_state(doc_id: str, version_id: str) -> bytes | None:
    snap = _versions(doc_id).document(version_id).get()
    return (snap.to_dict() or {}).get("state") if snap.exists else None


def delete_versions(doc_id: str) -> None:
    for snap in _versions(doc_id).select([]).stream():
        snap.reference.delete()
