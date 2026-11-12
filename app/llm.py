import os
import requests

PROVIDER = os.environ.get("CDS_LLM", "ollama").lower()


def ask_llm(system: str, prompt: str) -> str:
    if PROVIDER == "anthropic":
        return _anthropic(system, prompt)
    return _ollama(system, prompt)


def _ollama(system: str, prompt: str) -> str:
    model = os.environ.get("OLLAMA_MODEL", "llama3.2")
    try:
        r = requests.post(
            "http://localhost:11434/api/chat",
            json={
                "model": model,
                "stream": False,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": prompt},
                ],
                "options": {"temperature": 0},
            },
            timeout=300,
        )
        r.raise_for_status()
    except requests.ConnectionError:
        raise RuntimeError("Could not reach Ollama at localhost:11434. Is it installed and running?")
    except requests.HTTPError as e:
        raise RuntimeError(f"Ollama returned an error (is the model '{model}' pulled?): {e}")
    return r.json()["message"]["content"].strip()


def _anthropic(system: str, prompt: str) -> str:
    try:
        import anthropic
    except ImportError:
        raise RuntimeError("The 'anthropic' package is not installed. Run: pip install anthropic")
    if not os.environ.get("ANTHROPIC_API_KEY"):
        raise RuntimeError("ANTHROPIC_API_KEY is not set in the terminal that runs the server.")
    client = anthropic.Anthropic()
    message = client.messages.create(
        model=os.environ.get("ANTHROPIC_MODEL", "claude-haiku-5-5"),
        max_tokens=800,
        system=system,
        messages=[{"role": "user", "content": prompt}],
    )
    return "".join(b.text for b in message.content if b.type == "text").strip()