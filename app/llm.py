import json
import os
import threading
from collections.abc import Iterator

import requests

PROVIDER = os.environ.get("CDS_LLM", "ollama").lower()
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "llama3.2")
#keep the model in memory between questions: reloading it from disk takes seconds
KEEP_ALIVE = os.environ.get("OLLAMA_KEEP_ALIVE", "1h")
MAX_ANSWER_TOKENS = 300    #answers are one or two sentences; stops runaway output
_supports_think = True     #set to False once the model rejects the "think" switch


def ask_llm(system: str, prompt: str) -> str:
    return "".join(stream_llm(system, prompt)).strip()


def stream_llm(system: str, prompt: str) -> Iterator[str]:
    """Yield the answer piece by piece as the model writes it."""
    if PROVIDER == "anthropic":
        yield from _anthropic(system, prompt)
    else:
        yield from _ollama(system, prompt)


def warm_up() -> None:
    """Load the local model in the background so the first question is not slow."""
    if PROVIDER == "anthropic":
        return

    def load():
        try:
            requests.post(
                f"{OLLAMA_URL}/api/generate",
                json={"model": OLLAMA_MODEL, "keep_alive": KEEP_ALIVE},
                timeout=300,
            )
        except requests.RequestException:
            pass   #Ollama not running yet: the first question will report it

    threading.Thread(target=load, daemon=True).start()


def _ollama(system: str, prompt: str) -> Iterator[str]:
    global _supports_think
    body = {
        "model": OLLAMA_MODEL,
        "stream": True,
        "keep_alive": KEEP_ALIVE,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        "options": {"temperature": 0, "num_predict": MAX_ANSWER_TOKENS},
    }
    try:
        if _supports_think:
            #reasoning models otherwise "think" for hundreds of tokens before answering
            r = requests.post(f"{OLLAMA_URL}/api/chat", json={**body, "think": False}, stream=True, timeout=300)
            if r.status_code == 400 and "think" in r.text:
                _supports_think = False
        if not _supports_think:
            r = requests.post(f"{OLLAMA_URL}/api/chat", json=body, stream=True, timeout=300)
        r.raise_for_status()
    except requests.ConnectionError:
        raise RuntimeError(f"Could not reach Ollama at {OLLAMA_URL}. Is it installed and running?")
    except requests.HTTPError as e:
        raise RuntimeError(f"Ollama returned an error (is the model '{OLLAMA_MODEL}' pulled?): {e}")

    with r:
        for line in r.iter_lines():
            if not line:
                continue
            data = json.loads(line)
            if data.get("error"):
                raise RuntimeError(f"Ollama error: {data['error']}")
            piece = data.get("message", {}).get("content", "")
            if piece:
                yield piece
            if data.get("done"):
                break


def _anthropic(system: str, prompt: str) -> Iterator[str]:
    try:
        import anthropic
    except ImportError:
        raise RuntimeError("The 'anthropic' package is not installed. Run: pip install anthropic")
    if not os.environ.get("ANTHROPIC_API_KEY"):
        raise RuntimeError("ANTHROPIC_API_KEY is not set in the terminal that runs the server.")
    client = anthropic.Anthropic()
    with client.messages.stream(
        model=os.environ.get("ANTHROPIC_MODEL", "claude-haiku-5-5"),
        max_tokens=800,
        system=system,
        messages=[{"role": "user", "content": prompt}],
    ) as stream:
        yield from stream.text_stream
