def chunk_text(text: str, size: int = 800, overlap: int = 150) -> list[str]:
    """Split text into overlapping chunks, preferring to cut at sentence ends."""
    text = " ".join(text.split())  # collapse extra whitespace and newlines
    chunks = []
    start = 0

    while start < len(text):
        end = min(start + size, len(text))

        # Try to end the chunk at a sentence boundary instead of mid-sentence
        if end < len(text):
            cut = max(
                text.rfind(". ", start, end),
                text.rfind("? ", start, end),
                text.rfind("! ", start, end),
            )
            if cut > start + size // 2:
                end = cut + 1

        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)

        if end >= len(text):
            break
        start = end - overlap

    return chunks