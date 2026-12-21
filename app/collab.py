"""Live co-editing over WebSocket, speaking the y-websocket protocol.

Each open workspace document has a room holding its Yjs document. Edits from
one person are merged into it and passed on to everyone else in the room, and
the result is saved to Firestore a couple of seconds after the last change and
when the last person leaves. Cursor/presence ("awareness") messages are only
passed on, never stored.
"""
import asyncio
from datetime import datetime, timedelta, timezone

from fastapi import WebSocket, WebSocketDisconnect
from pycrdt import (
    Doc, YMessageType, YSyncMessageType, create_sync_message, create_update_message,
    handle_sync_message, read_message,
)

from app import workspace_db
from app.auth_routes import user_from_token

SAVE_DELAY = 2.0   #seconds after the last change before saving
VERSION_EVERY = timedelta(minutes=10)   #version history: at most one snapshot this often while editing

#close codes the browser uses to explain why it cannot join (it stops reconnecting)
CLOSE_UNAUTHORIZED = 4401
CLOSE_NOT_FOUND = 4404
CLOSE_NO_ACCESS = 4403        #their access was removed
CLOSE_ACCESS_CHANGED = 4000   #their role changed: the browser reloads its permissions and reconnects (4400-4499 would stop reconnecting)


#varint helpers for awareness messages (lib0 encoding)
def _read_varuint(data: bytes, pos: int) -> tuple[int, int]:
    num, shift = 0, 0
    while True:
        byte = data[pos]
        pos += 1
        num |= (byte & 0x7F) << shift
        shift += 7
        if byte < 0x80:
            return num, pos


def _write_varuint(num: int) -> bytes:
    out = bytearray()
    while num > 0x7F:
        out.append(0x80 | (num & 0x7F))
        num >>= 7
    out.append(num)
    return bytes(out)


def _write_varbytes(data: bytes) -> bytes:
    return _write_varuint(len(data)) + data


def _awareness_clients(message: bytes) -> dict[int, int]:
    """client id -> clock found in an awareness message (after its type byte)."""
    try:
        payload = read_message(message[1:])
        count, pos = _read_varuint(payload, 0)
        clients = {}
        for _ in range(count):
            client, pos = _read_varuint(payload, pos)
            clock, pos = _read_varuint(payload, pos)
            length, pos = _read_varuint(payload, pos)
            pos += length
            clients[client] = clock
        return clients
    except Exception:
        return {}


def _awareness_removal(clients: dict[int, int]) -> bytes:
    """Tell the others that these clients left, so their cursors disappear at once."""
    body = _write_varuint(len(clients))
    for client, clock in clients.items():
        body += _write_varuint(client) + _write_varuint(clock + 1) + _write_varbytes(b"null")
    return bytes([YMessageType.AWARENESS]) + _write_varbytes(body)


class Room:
    def __init__(self, doc_id: str):
        self.doc_id = doc_id
        self.ydoc = Doc()
        self.clients: dict[WebSocket, dict] = {}
        self.roles: dict[WebSocket, str] = {}   #member / edit / view
        self.awareness: dict[WebSocket, bytes] = {}
        self.awareness_ids: dict[WebSocket, dict[int, int]] = {}
        self.dirty = False
        self.last_editor: str | None = None
        self.save_task: asyncio.Task | None = None
        self.editors_since_version: set[str] = set()
        self.last_version_at: datetime | None = None
        self.version_time_loaded = False

    async def load(self) -> None:
        state = await asyncio.to_thread(workspace_db.load_state, self.doc_id)
        if state:
            self.ydoc.apply_update(state)

    async def broadcast(self, message: bytes, sender: WebSocket | None = None) -> None:
        for ws in list(self.clients):
            if ws is sender:
                continue
            try:
                await ws.send_bytes(message)
            except Exception:
                pass   #a closed socket is cleaned up by its own handler

    def changed(self, user: dict) -> None:
        self.dirty = True
        self.last_editor = user.get("name")
        self.editors_since_version.add(user.get("name") or "Someone")
        if self.save_task is None or self.save_task.done():
            self.save_task = asyncio.create_task(self._save_soon())

    async def _save_soon(self) -> None:
        await asyncio.sleep(SAVE_DELAY)
        await self.save()

    async def save(self) -> None:
        if not self.dirty:
            return
        self.dirty = False
        state = self.ydoc.get_update()
        try:
            await asyncio.to_thread(workspace_db.save_state, self.doc_id, state, self.last_editor)
        except Exception as e:
            print(f"[workspace] could not save {self.doc_id}: {e}")
            self.dirty = True
            return
        await self.snapshot()

    async def snapshot(self, force: bool = False, label: str | None = None) -> None:
        """Add a version-history entry if editing happened and enough time passed (or force)."""
        if not self.editors_since_version and not label:
            return
        try:
            if not self.version_time_loaded:
                self.last_version_at = await asyncio.to_thread(workspace_db.last_version_time, self.doc_id)
                self.version_time_loaded = True
            now = datetime.now(timezone.utc)
            if not (force or label or self.last_version_at is None or now - self.last_version_at >= VERSION_EVERY):
                return
            editors = list(self.editors_since_version)
            self.editors_since_version = set()
            self.last_version_at = now
            await asyncio.to_thread(workspace_db.add_version, self.doc_id, self.ydoc.get_update(), editors, label)
        except Exception as e:
            print(f"[workspace] could not add a version of {self.doc_id}: {e}")


_rooms: dict[str, Room] = {}
_rooms_lock = asyncio.Lock()


async def _join(doc_id: str, ws: WebSocket, user: dict, role: str) -> Room:
    async with _rooms_lock:
        room = _rooms.get(doc_id)
        if room is None:
            room = Room(doc_id)
            await room.load()
            _rooms[doc_id] = room
        room.clients[ws] = user
        room.roles[ws] = role
        return room


async def _leave(room: Room, ws: WebSocket) -> None:
    room.clients.pop(ws, None)
    room.roles.pop(ws, None)
    room.awareness.pop(ws, None)
    gone = room.awareness_ids.pop(ws, None)
    if gone:
        await room.broadcast(_awareness_removal(gone))
    if not room.clients:
        await room.save()
        await room.snapshot(force=True)   #a version for each editing session
        async with _rooms_lock:
            if not room.clients and _rooms.get(room.doc_id) is room:
                del _rooms[room.doc_id]


async def close_room(doc_id: str) -> None:
    """Disconnect everyone from a document that was deleted."""
    room = _rooms.pop(doc_id, None)
    if room is None:
        return
    room.dirty = False
    for ws in list(room.clients):
        try:
            await ws.close(code=CLOSE_NOT_FOUND)
        except Exception:
            pass


async def flush(doc_id: str) -> None:
    """Save a document's latest content now (used before filing it)."""
    room = _rooms.get(doc_id)
    if room is not None:
        await room.save()


async def refresh_access(doc_id: str) -> None:
    """Apply sharing changes to people who have the document open right now."""
    room = _rooms.get(doc_id)
    if room is None:
        return
    record = await asyncio.to_thread(workspace_db.get, doc_id)
    for ws, user in list(room.clients.items()):
        role = workspace_db.access_role(record, user) if record else None
        if role == room.roles.get(ws):
            continue
        try:
            await ws.close(code=CLOSE_NO_ACCESS if role is None else CLOSE_ACCESS_CHANGED)
        except Exception:
            pass


async def label_version(doc_id: str, label: str, user: dict) -> None:
    """Add a named version, e.g. when the document is filed or a version is restored."""
    room = _rooms.get(doc_id)
    if room is not None:
        room.editors_since_version.add(user.get("name") or "Someone")
        await room.snapshot(label=label)
        return
    state = await asyncio.to_thread(workspace_db.load_state, doc_id)
    if state:
        await asyncio.to_thread(workspace_db.add_version, doc_id, state, [user.get("name")], label)


async def serve(ws: WebSocket, doc_id: str, token: str) -> None:
    await ws.accept()
    try:
        user = await asyncio.to_thread(user_from_token, token)
    except Exception:
        await ws.close(code=CLOSE_UNAUTHORIZED)
        return
    record = await asyncio.to_thread(workspace_db.get, doc_id)
    if record is None:
        await ws.close(code=CLOSE_NOT_FOUND)
        return
    role = workspace_db.access_role(record, user)
    if role is None:
        await ws.close(code=CLOSE_NO_ACCESS)
        return

    room = await _join(doc_id, ws, user, role)
    try:
        #start syncing: ask for what the browser has, and send everyone's cursors
        await ws.send_bytes(create_sync_message(room.ydoc))
        for other, message in list(room.awareness.items()):
            if other is not ws:
                await ws.send_bytes(message)

        while True:
            message = await ws.receive_bytes()
            if not message:
                continue
            kind = message[0]
            if kind == YMessageType.SYNC and len(message) > 1:
                sync_type = message[1]
                if sync_type != YSyncMessageType.SYNC_STEP1 and room.roles.get(ws) == "view":
                    continue   #view-only: never accept their changes
                reply = handle_sync_message(message[1:], room.ydoc)
                if reply is not None:
                    await ws.send_bytes(reply)
                if sync_type in (YSyncMessageType.SYNC_STEP2, YSyncMessageType.SYNC_UPDATE):
                    update = read_message(message[2:])
                    if update != b"\x00\x00":
                        await room.broadcast(create_update_message(update), sender=ws)
                        room.changed(user)
            elif kind == YMessageType.AWARENESS:
                room.awareness[ws] = message
                ids = _awareness_clients(message)
                if ids:
                    room.awareness_ids.setdefault(ws, {}).update(ids)
                await room.broadcast(message, sender=ws)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        await _leave(room, ws)
