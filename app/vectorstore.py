import chromadb
from sentence_transformers import SentenceTransformer

model = SentenceTransformer("all-MiniLM-L6-v2")
client = chromadb.PersistentClient(path="chroma_db")
collection = client.get_or_create_collection(
    "documents", metadata={"hnsw:space": "cosine"}
)


def add_document(doc_id: str, filename: str, chunks: list[str]) -> None:
    if not chunks:
        return
    embeddings = model.encode(chunks).tolist()
    collection.upsert(
        ids=[f"{doc_id}_{i}" for i in range(len(chunks))],
        documents=chunks,
        embeddings=embeddings,
        metadatas=[
            {"doc_id": doc_id, "filename": filename, "chunk": i}
            for i in range(len(chunks))
        ],
    )


def search(query: str, k: int = 5) -> list[dict]:
    if collection.count() == 0:
        return []

    query_embedding = model.encode([query]).tolist()
    res = collection.query(
        query_embeddings=query_embedding,
        n_results=min(k * 3, collection.count()),
    )

    best = {}
    for text, meta, dist in zip(
        res["documents"][0], res["metadatas"][0], res["distances"][0]
    ):
        score = round(1 - dist, 3)  # cosine similarity: higher = more relevant
        doc = meta["doc_id"]
        if doc not in best or score > best[doc]["score"]:
            best[doc] = {
                "doc_id": doc,
                "filename": meta["filename"],
                "score": score,
                "snippet": text[:300],
            }

    return sorted(best.values(), key=lambda r: r["score"], reverse=True)[:k]


def list_documents() -> list[dict]:
    res = collection.get(include=["metadatas"])
    docs = {}
    for meta in res["metadatas"]:
        d = docs.setdefault(
            meta["doc_id"],
            {"doc_id": meta["doc_id"], "filename": meta["filename"], "chunks": 0},
        )
        d["chunks"] += 1
    return list(docs.values())


def delete_document(doc_id: str) -> None:
    collection.delete(where={"doc_id": doc_id})

def get_chunks(doc_id: str) -> list[str]:
    res = collection.get(where={"doc_id": doc_id}, include=["documents", "metadatas"])
    pairs = sorted(zip(res["metadatas"], res["documents"]), key=lambda p: p[0]["chunk"])
    return [doc for _, doc in pairs]

def search_chunks(query: str, k: int = 5, doc_ids: list[str] | None = None) -> list[dict]:
    available = collection.count()
    kwargs = {}
    if doc_ids is not None:
        if not doc_ids:
            return []
        kwargs["where"] = {"doc_id": {"$in": doc_ids}}
        available = len(collection.get(where=kwargs["where"], include=[])["ids"])
    if available == 0:
        return []

    res = collection.query(
        query_embeddings=model.encode([query]).tolist(),
        n_results=min(k, available),
        **kwargs,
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