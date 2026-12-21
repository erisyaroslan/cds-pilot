"""AI assistant conversations, saved per user so they can be read again later."""
from datetime import datetime, timezone

from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.firebase_client import get_db

TITLE_LENGTH = 80
LIST_LIMIT = 100


def _col():
    return get_db().collection("conversations")


def _iso(value) -> str | None:
    return value.isoformat() if hasattr(value, "isoformat") else value


def list_for_user(uid: str) -> list[dict]:
    """Newest first, without the messages (titles only)."""
    snaps = (
        _col()
        .where(filter=FieldFilter("uid", "==", uid))
        .select(["title", "created_at", "updated_at", "message_count"])
        .stream()
    )
    items = [
        {
            "id": s.id,
            "title": s.get("title"),
            "created_at": _iso(s.get("created_at")),
            "updated_at": _iso(s.get("updated_at")),
            "message_count": s.get("message_count") or 0,
        }
        for s in snaps
    ]
    #sorted here, so no composite Firestore index is needed
    items.sort(key=lambda c: c["updated_at"] or "", reverse=True)
    return items[:LIST_LIMIT]


def get_for_user(conversation_id: str, uid: str):
    snap = _col().document(conversation_id).get()
    if not snap.exists or snap.get("uid") != uid:
        return None
    data = snap.to_dict()
    return {
        "id": snap.id,
        "title": data.get("title"),
        "created_at": _iso(data.get("created_at")),
        "updated_at": _iso(data.get("updated_at")),
        "messages": data.get("messages", []),
    }


def save_exchange(conversation_id: str | None, uid: str, question: str, answer: dict) -> str:
    """Add one question and its answer; starts a new conversation when no id is given."""
    now = datetime.now(timezone.utc)
    messages = [
        {"role": "user", "content": question, "at": now.isoformat()},
        {
            "role": "assistant",
            "content": answer["answer"],
            "sources": answer.get("sources", []),
            "at": now.isoformat(),
        },
    ]
    if conversation_id:
        _col().document(conversation_id).update({
            "messages": firestore.ArrayUnion(messages),
            "message_count": firestore.Increment(len(messages)),
            "updated_at": now,
        })
        return conversation_id

    title = " ".join(question.split())
    if len(title) > TITLE_LENGTH:
        title = title[:TITLE_LENGTH].rsplit(" ", 1)[0] + "…"
    ref = _col().document()
    ref.set({
        "uid": uid,
        "title": title,
        "messages": messages,
        "message_count": len(messages),
        "created_at": now,
        "updated_at": now,
    })
    return ref.id


def delete(conversation_id: str) -> None:
    _col().document(conversation_id).delete()
