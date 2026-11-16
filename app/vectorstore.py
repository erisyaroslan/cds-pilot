import chromadb
from sentence_transformers import SentenceTransformer

model = SentenceTransformer("all-MiniLM-L6-v2")
client = chromadb.PersistentClient(path="chroma_db")
collection = client.get_or_create_collection(
    "documents", metadata={"hnsw:space": "cosine"}
)


def _where(department_id: str, doc_ids=None) -> dict:
    """Chroma filter: always this department, and optionally only these documents."""
    conditions = [{"department_id": department_id}]
    if doc_ids is not None:
        conditions.append({"doc_id": {"$in": list(doc_ids)}})
    return conditions[0] if len(conditions) == 1 else {"$and": conditions}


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


def search(query: str, department_id: str, k: int = 5) -> list[dict]:
    """Best matching documents in ONE department, one result per document."""
    where = _where(department_id)
    available = _count(where)
    if available == 0:
        return []

    res = collection.query(
        query_embeddings=model.encode([query]).tolist(),
        n_results=min(k * 3, available),
        where=where,
    )
    best = {}
    for text, meta, dist in zip(
        res["documents"][0], res["metadatas"][0], res["distances"][0]
    ):
        score = round(1 - dist, 3)
        doc = meta["doc_id"]
        if doc not in best or score > best[doc]["score"]:
            best[doc] = {
                "doc_id": doc,
                "filename": meta["filename"],
                "score": score,
                "snippet": text[:300],
            }
    return sorted(best.values(), key=lambda r: r["score"], reverse=True)[:k]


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


def delete_document(doc_id: str) -> None:
    """Remove all chunks of a document from the vector store."""
    collection.delete(where={"doc_id": doc_id})