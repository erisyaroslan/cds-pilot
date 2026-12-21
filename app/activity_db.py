"""Department activity: a shared timeline of the work people do in a department.

Stored under departments/{id}/activity so it can be ordered by time without
a composite Firestore index. Logging never interrupts the action it records.
"""
from datetime import datetime, timezone

from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.firebase_client import get_db

PAGE_SIZE = 30
MAX_PAGE_SIZE = 100

#what each action means, so callers cannot log free-form strings
ACTIONS = {
    "uploaded", "filed", "moved_to_bin", "restored", "deleted_forever", "auto_deleted",
    "custom_extracted", "custom_removed", "folder_created", "folder_updated", "folder_deleted",
    "workspace_created", "workspace_filed", "workspace_deleted", "workspace_shared", "workspace_unshared",
}


def _col(department_id: str):
    return get_db().collection("departments").document(department_id).collection("activity")


def log(department_id: str, user: dict | None, action: str, **details) -> None:
    """Record one action. user=None means the system did it (e.g. the recycle-bin clean-up)."""
    if action not in ACTIONS:
        raise ValueError(f"Unknown activity action: {action}")
    try:
        _col(department_id).add({
            "action": action,
            "uid": user["uid"] if user else None,
            "name": (user.get("name") or "Unknown") if user else "System",
            "at": datetime.now(timezone.utc),
            **{k: v for k, v in details.items() if v is not None},
        })
    except Exception as e:   #history is helpful, but never worth failing the real action
        print(f"[activity] could not log {action}: {e}")


def recent(department_id: str, limit: int = PAGE_SIZE, before: datetime | None = None) -> list[dict]:
    """Newest first. Pass the last item's time as `before` to get the next page."""
    query = _col(department_id).order_by("at", direction=firestore.Query.DESCENDING)
    if before:
        query = query.where(filter=FieldFilter("at", "<", before))
    items = []
    for snap in query.limit(min(max(limit, 1), MAX_PAGE_SIZE)).stream():
        data = snap.to_dict()
        data["id"] = snap.id
        data["at"] = data["at"].isoformat()
        items.append(data)
    return items
