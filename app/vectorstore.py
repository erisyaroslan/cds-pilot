import re
import chromadb
from sentence_transformers import SentenceTransformer

model = SentenceTransformer("all-MiniLM-L6-v2")
client = chromadb.PersistentClient(path="chroma_db")
collection = client.get_or_create_collection(
    "documents", metadata={"hnsw:space": "cosine"}
)


def _where(department_id: str, doc_ids=None) -> dict:
    """Chroma filter: this department, never the recycle bin, optionally only these documents."""
    #chunks stored before the recycle bin existed have no "deleted" key; $ne still matches them
    conditions = [{"department_id": department_id}, {"deleted": {"$ne": True}}]
    if doc_ids is not None:
        conditions.append({"doc_id": {"$in": list(doc_ids)}})
    return {"$and": conditions}


def _count(where: dict) -> int:
    return len(collection.get(where=where, include=[])["ids"])


def add_document(doc_id: str, filename: str, chunks: list[str], department_id: str) -> None:
    """Embed the chunks and store them, tagged with the department that owns them."""
    if not chunks:
        return
    embeddings = model.encode(chunks).tolist()
    collection.upsert(
        ids=[f"{doc_id}_{i}" for i in range(len(chunks))],
        documents=chunks,
        embeddings=embeddings,
        metadatas=[
            {"doc_id": doc_id, "filename": filename, "chunk": i, "department_id": department_id}
            for i in range(len(chunks))
        ],
    )


#a document is listed only when it is actually related to the search:
SEMANTIC_MIN = 0.40     #a strong meaning match on its own...
SEMANTIC_MARGIN = 0.10  #...and close to the best meaning match
TOP_MIN = 0.25          #the single best match also counts if it has half the words
STOPWORDS = {
    "a", "an", "and", "are", "about", "for", "from", "in", "is", "of", "on", "or",
    "the", "to", "with", "what", "which", "who", "where", "when", "any", "all", "by",
}


def _terms(query: str) -> list[str]:
    words = re.findall(r"\w+", query.lower())
    return [w for w in words if w not in STOPWORDS and (len(w) > 1 or w.isdigit())]


def _keyword_hit(text: str, query: str, terms: list[str]) -> int | None:
    """Where the search words appear in this text, or None if they do not all appear."""
    lowered = text.lower()
    phrase = " ".join(query.lower().split())
    at = lowered.find(phrase)
    if at >= 0:
        return at
    if not terms:
        return None
    found = [re.search(rf"\b{re.escape(t)}", lowered) for t in terms]
    return found[0].start() if all(found) else None


def _coverage(text: str, terms: list[str]) -> float:
    """Share of the search words that appear in the text (0 to 1)."""
    if not terms:
        return 0
    lowered = text.lower()
    return sum(bool(re.search(rf"\b{re.escape(t)}", lowered)) for t in terms) / len(terms)


def _snippet(text: str, at: int, length: int = 300) -> str:
    start = max(0, at - 80)
    piece = text[start:start + length].strip()
    return ("…" if start else "") + piece


def search(query: str, department_id: str, k: int = 5) -> list[dict]:
    """Documents in ONE department related to the search, one result per document.

    Related means the document contains the search words (or the exact phrase),
    or its meaning is a strong match. Unrelated documents are never padded in.
    """
    where = _where(department_id)
    stored = collection.get(where=where, include=["documents", "metadatas"])
    if not stored["ids"]:
        return []

    terms = _terms(query)
    res = collection.query(
        query_embeddings=model.encode([query]).tolist(),
        n_results=len(stored["ids"]),
        where=where,
    )

    #best meaning match per document
    semantic = {}
    for text, meta, dist in zip(res["documents"][0], res["metadatas"][0], res["distances"][0]):
        score = round(1 - dist, 3)
        if meta["doc_id"] not in semantic or score > semantic[meta["doc_id"]][0]:
            semantic[meta["doc_id"]] = (score, text, meta["filename"])

    #documents that contain the words searched for (checked chunk by chunk, in order)
    keyword, coverage = {}, {}
    for text, meta in sorted(
        zip(stored["documents"], stored["metadatas"]), key=lambda p: p[1]["chunk"]
    ):
        doc_id = meta["doc_id"]
        coverage[doc_id] = max(coverage.get(doc_id, 0), _coverage(f"{meta['filename']} {text}", terms))
        if doc_id in keyword:
            continue
        if _keyword_hit(meta["filename"], query, terms) is not None:
            keyword[doc_id] = text[:300]
            continue
        at = _keyword_hit(text, query, terms)
        if at is not None:
            keyword[doc_id] = _snippet(text, at)

    best = max((s for s, _, _ in semantic.values()), default=0)
    results = []
    for doc_id, (score, text, filename) in semantic.items():
        strong = score >= SEMANTIC_MIN and score >= best - SEMANTIC_MARGIN
        if score == best and score >= TOP_MIN and coverage.get(doc_id, 0) >= 0.5:
            strong = True   #e.g. "shipping manifest" for a document titled "Delivery Manifest"
        if doc_id not in keyword and not strong:
            continue
        results.append({
            "doc_id": doc_id,
            "filename": filename,
            "score": score,
            "match": "both" if doc_id in keyword and strong else "keyword" if doc_id in keyword else "meaning",
            "snippet": keyword.get(doc_id) or text[:300],
        })

    #exact word matches first, then by how close the meaning is
    results.sort(key=lambda r: (r["match"] != "meaning", r["score"]), reverse=True)
    return results[:k]


def search_chunks(
    query: str, department_id: str, k: int = 5, doc_ids: list[str] | None = None
) -> list[dict]:
    """Best matching chunks in ONE department, for the chat."""
    if doc_ids is not None and not list(doc_ids):
        return []
    where = _where(department_id, doc_ids)
    available = _count(where)
    if available == 0:
        return []

    res = collection.query(
        query_embeddings=model.encode([query]).tolist(),
        n_results=min(k, available),
        where=where,
    )
    chunks = []
    for text, meta, dist in zip(
        res["documents"][0], res["metadatas"][0], res["distances"][0]
    ):
        chunks.append({
            "doc_id": meta["doc_id"],
            "filename": meta["filename"],
            "chunk": meta["chunk"],
            "text": text,
            "score": round(1 - dist, 3),
        })
    return chunks


def get_chunks(doc_id: str) -> list[str]:
    """Return a document's stored chunks in their original order."""
    res = collection.get(where={"doc_id": doc_id}, include=["documents", "metadatas"])
    pairs = sorted(zip(res["metadatas"], res["documents"]), key=lambda p: p[0]["chunk"])
    return [doc for _, doc in pairs]


def set_deleted(doc_id: str, deleted: bool) -> None:
    """Hide a document's chunks from search and chat (recycle bin), or show them again."""
    res = collection.get(where={"doc_id": doc_id}, include=["metadatas"])
    if res["ids"]:
        collection.update(
            ids=res["ids"],
            metadatas=[{**meta, "deleted": deleted} for meta in res["metadatas"]],
        )


def delete_document(doc_id: str) -> None:
    """Remove all chunks of a document from the vector store."""
    collection.delete(where={"doc_id": doc_id})