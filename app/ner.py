import re
from collections import defaultdict

CUSTOM_MODEL = "urchade/gliner_medium-v2.1"
_gliner = None


def _get_gliner():
    global _gliner
    if _gliner is None:
        from gliner import GLiNER
        _gliner = GLiNER.from_pretrained(CUSTOM_MODEL)
    return _gliner


# ---------- Default entity types ----------
DEFAULT_LABELS = {
    "person name": ("PERSON", 0.60),
    "company name": ("ORGANIZATION", 0.70),
    "full address": ("ADDRESS", 0.35),
    "city or country": ("LOCATION", 0.70),
}

COMPANY_SUFFIX = re.compile(
    r"\b(sdn\.?\s*bhd|bhd|berhad|ltd|limited|pte|inc|llc|corp|corporation|"
    r"co\.|company|plc|gmbh|group|holdings|enterprise|trading|industries|oy|pt)\b",
    re.IGNORECASE,
)
# Words that end a company name. Used to split two companies stuck together.
SUFFIX_END = {
    "bhd", "berhad", "ltd", "limited", "inc", "llc", "corp", "corporation",
    "gmbh", "plc", "co",
}
SUFFIX_WORDS = SUFFIX_END | {"sdn", "pte"}

# Words that show a title or heading, not a company
GENERIC_WORDS = {
    "invoice", "report", "statement", "agreement", "contract", "certificate",
    "letter", "notice", "order", "form", "application", "summary", "receipt",
    "quotation", "schedule", "page", "date", "total", "amount", "document",
    "memo", "minutes", "policy", "procedure", "voyage", "details", "terms",
    "conditions", "notes", "remarks", "copy", "original", "waybill", "manifest",
    "shipper", "consignee", "consignor", "destination", "origin", "facility",
}


def _words(text: str) -> list[str]:
    return re.findall(r"[A-Za-z]+", text)


def _split_companies(text: str) -> list[str]:
    """'Silverpine Robotics Corp. Heartland Automated Warehousing Inc.' -> two names."""
    parts, current = [], []
    for token in text.split():
        current.append(token)
        if token.lower().strip(".,;") in SUFFIX_END:
            parts.append(" ".join(current))
            current = []
    if current:
        parts.append(" ".join(current))
    return parts


def _valid_org(text: str) -> bool:
    words = _words(text)
    if len(text) < 3 or not words or len(words) > 8:
        return False
    if all(w.lower() in SUFFIX_WORDS for w in words):
        return False  # just "Ltd" or "Sdn Bhd" on its own
    if COMPANY_SUFFIX.search(text):
        return True
    if any(w.lower() in GENERIC_WORDS for w in words):
        return False
    digits = sum(c.isdigit() for c in text)
    return digits / len(text) < 0.3


def _valid_person(text: str) -> bool:
    words = _words(text)
    if len(text) < 3 or not words or len(words) > 5:
        return False
    if any(c.isdigit() for c in text):
        return False
    return not any(w.lower() in GENERIC_WORDS for w in words)


def _valid_location(text: str) -> bool:
    return len(text) >= 3 and len(text.split()) <= 3 and not any(c.isdigit() for c in text)


# ---------- Address handling ----------
STREET_WORDS = re.compile(
    r"\b(?:jalan|jln|lorong|lrg|taman|tmn|persiaran|lebuh|lebuhraya|bandar|kampung|"
    r"seksyen|lot|unit|level|floor|tingkat|blok|block|wisma|menara|bangunan|plaza|"
    r"complex|kompleks|road|street|avenue|boulevard|drive|lane|court|highway|"
    r"center|centre|industrial|estate|tower|building|suite|p\.?o\.? box)\b",
    re.IGNORECASE,
)
REGION_WORDS = re.compile(
    r"\b(?:selangor|johor|penang|pulau pinang|perak|kedah|kelantan|terengganu|pahang|"
    r"melaka|sabah|sarawak|perlis|negeri sembilan|kuala lumpur|putrajaya|labuan|"
    r"malaysia|singapore|indonesia|thailand|brunei|china|india|jakarta|"
    r"united states|usa|canada|united kingdom|australia|japan|korea|vietnam|"
    r"philippines|hong kong|taiwan|germany|france|netherlands)\b",
    re.IGNORECASE,
)
# 5-6 digit postcode, or a Canadian one like V5C 4E6. Not part of an ID like BOL-2026-99304.
POSTCODE = re.compile(r"(?<![\w#-])(?:\d{5,6}|[A-Z]\d[A-Z] ?\d[A-Z]\d)(?![\w-])")
NOT_ADDRESS_LINE = re.compile(
    r"^\s*(tel|fax|phone|mob|mobile|email|e-mail|attn|date|ref|invoice|bill|ship|"
    r"consignee|notify|to|from|www|http|total|amount)\b",
    re.IGNORECASE,
)
ADDRESS_LABEL = re.compile(r"^\s*(address|addr|alamat|add)\s*[:.-]\s*", re.IGNORECASE)


def _is_address_line(line: str, going_up: bool = False) -> bool:
    line = line.strip()
    if len(line) < 4 or len(line) > 150 or "@" in line or NOT_ADDRESS_LINE.match(line):
        return False
    if STREET_WORDS.search(line):
        return True
    if POSTCODE.search(line) and (REGION_WORDS.search(line) or "," in line):
        return True  # a postcode alone (e.g. 'ISO 17712') is not enough
    # A line with only a state or country counts when it sits BELOW the street lines
    return not going_up and bool(REGION_WORDS.search(line))


def _looks_like_address(text: str) -> bool:
    """A street word or a country/state word, or a postcode in a comma-separated text."""
    return bool(
        STREET_WORDS.search(text)
        or REGION_WORDS.search(text)
        or (POSTCODE.search(text) and "," in text)
    )


def _valid_address(text: str) -> bool:
    return 12 <= len(text) <= 250 and _looks_like_address(text)


def _expand_address(chunk: str, start: int, end: int) -> str:
    """Grow an address hit to the full block of address lines around it."""
    lines, pos = [], 0
    for line in chunk.split("\n"):
        lines.append((pos, pos + len(line), line))
        pos += len(line) + 1

    touched = [i for i, (s, e, _) in enumerate(lines) if s < end and e > start]
    if not touched:
        return chunk[start:end]
    first, last = touched[0], touched[-1]

    while first > 0 and _is_address_line(lines[first - 1][2], going_up=True):
        first -= 1
    while last < len(lines) - 1 and _is_address_line(lines[last + 1][2]):
        last += 1

    pieces = []
    for i in range(first, last + 1):
        s, e, line = lines[i]
        if not _is_address_line(line):
            # The model hit a line that is not an address line (a name, a label...).
            # Keep only the covered part, and only if that part looks like an address.
            line = chunk[max(s, start):min(e, end)] if i in touched else ""
            if not _looks_like_address(line):
                continue
        piece = ADDRESS_LABEL.sub("", line).strip(" ,;:")
        if piece:
            pieces.append(piece)
    return ", ".join(pieces)


def _address_anchors(chunk: str) -> list[tuple[int, int]]:
    """Lines with a postcode and an address clue are almost always address endings."""
    anchors, pos = [], 0
    for line in chunk.split("\n"):
        if POSTCODE.search(line) and _is_address_line(line):
            anchors.append((pos, pos + len(line)))
        pos += len(line) + 1
    return anchors


def _drop_fragments(items: list[str]) -> list[str]:
    keep = []
    for item in items:
        parts = [p.strip().lower() for p in item.split(",") if p.strip()]
        longer = [o.lower() for o in items if len(o) > len(item)]
        if parts and any(all(p in o for p in parts) for o in longer):
            continue
        keep.append(item)
    return keep


def _drop_substrings(items: list[str]) -> list[str]:
    lowered = [i.lower() for i in items]
    return [
        item for item, low in zip(items, lowered)
        if not any(low != other and low in other for other in lowered)
    ]


VALIDATORS = {
    "PERSON": _valid_person,
    "ORGANIZATION": _valid_org,
    "ADDRESS": _valid_address,
    "LOCATION": _valid_location,
}


def _model_view(chunk: str) -> str:
    """Models read ALL-CAPS text poorly, so show them Title Case instead."""
    letters = [c for c in chunk if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.7:
        return chunk.title()
    return chunk


# A company suffix that wrapped onto its own line ('...FORWARDING' / 'LTD.')
WRAPPED_SUFFIX = re.compile(
    r"[ \t]*\n[ \t]*((?:sdn\.?[ ]*)?bhd\.?|berhad|(?:pte\.?[ ]*)?ltd\.?|limited|inc\.?|"
    r"llc|corp\.?|plc)[ \t]*(?=\n|$)",
    re.IGNORECASE,
)


def _join_wrapped_suffix(chunk: str) -> str:
    return WRAPPED_SUFFIX.sub(r" \1", chunk)


# ---------- Pattern-based entities ----------
MONTHS = (
    r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|"
    r"jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|"
    r"dec(?:ember)?)"
)
DATE_PATTERNS = [
    re.compile(r"\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b"),
    re.compile(rf"\b\d{{1,2}}\s+{MONTHS}\.?\s+\d{{4}}\b", re.IGNORECASE),
    re.compile(rf"\b{MONTHS}\.?\s+\d{{1,2}},?\s+\d{{4}}\b", re.IGNORECASE),
]
EMAIL_PATTERN = re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b")
PHONE_CANDIDATE = re.compile(r"(?<![\w/.-])\+?\(?\d[\d\s().-]{6,17}\d(?![\w/-])")
PHONE_WORDS = re.compile(r"(tel|phone|mob|mobile|hp|fax|call|whatsapp|contact)\W{0,6}$", re.I)
ISO_DATE = re.compile(r"^\d{1,4}[/-]\d{1,2}[/-]\d{1,4}$")


def _phones(text: str) -> list[tuple[str, str]]:
    found = []
    for m in PHONE_CANDIDATE.finditer(text):
        raw = m.group().strip()
        digits = re.sub(r"\D", "", raw)
        if not 8 <= len(digits) <= 15 or len(set(digits)) < 4:
            continue
        if ISO_DATE.match(raw):
            continue

        before = text[max(0, m.start() - 20): m.start()]
        keyword = PHONE_WORDS.search(before)
        has_separator = bool(re.search(r"[\s().-]", raw))

        looks_international = raw.startswith("+")
        looks_local = raw.startswith("0") and has_separator and len(digits) <= 11
        if not (keyword or looks_international or looks_local):
            continue

        clean = re.sub(r"\s*\n\s*", " ", raw)       # a number wrapped over two lines
        clean = re.sub(r"-\s+(?=\d)", "-", clean)   # '555- 0174' -> '555-0174'
        label = "FAX" if keyword and keyword.group(1).lower() == "fax" else "PHONE"
        found.append((label, clean))
    return found


def _pattern_entities(text: str) -> list[tuple[str, str]]:
    found = []
    for pattern in DATE_PATTERNS:
        found += [("DATE", m.group().strip()) for m in pattern.finditer(text)]
    found += [("EMAIL", m.group().strip()) for m in EMAIL_PATTERN.finditer(text)]
    found += _phones(text)
    return found


# ---------- Company names by pattern (backup for the model) ----------
COMPANY_NAME = re.compile(
    r"\bPT[ ]+[A-Z][\w&.'-]*(?:[ ]+[A-Z][\w&.'-]*){0,4}"
    r"|\b[A-Z][\w&.'-]*(?:[ ]+[A-Z&][\w&.'-]*){0,5}[ ]+"
    r"(?i:sdn\.?[ ]*bhd\.?|berhad|bhd\.?|pte\.?[ ]*ltd\.?|ltd\.?|limited|inc\.?|llc|"
    r"corp\.?|corporation|co\.|gmbh|plc)(?![\w])"
)
LEADING_WORDS = {
    "bill", "to", "ship", "shipper", "consignee", "notify", "from", "attn", "dear",
    "for", "by", "of", "the", "and", "invoice", "company", "name", "buyer", "seller",
}


def _company_names(chunk: str) -> list[str]:
    names = []
    for m in COMPANY_NAME.finditer(chunk):
        words = m.group().split()
        while words and words[0].lower().strip(":,") in LEADING_WORDS:
            words.pop(0)
        if words:
            names += _split_companies(" ".join(words).strip(" ,.;:"))
    return names


# ---------- Default entities ----------
def extract_entities(chunks: list[str]) -> dict[str, list[str]]:
    model = _get_gliner()
    seen = defaultdict(dict)

    for chunk in chunks:
        chunk = _join_wrapped_suffix(chunk)
        view = _model_view(chunk)
        for ent in model.predict_entities(view, list(DEFAULT_LABELS), threshold=0.35):
            label, min_score = DEFAULT_LABELS[ent["label"]]
            if ent["score"] < min_score:
                continue
            start, end = ent.get("start"), ent.get("end")
            text = chunk[start:end] if start is not None else ent["text"]

            if label == "ADDRESS" and start is not None:
                pieces = [_expand_address(chunk, start, end)]
            else:
                pieces = text.split("\n")   # an entity never spans two lines
                if label == "ORGANIZATION":
                    pieces = [p for piece in pieces for p in _split_companies(piece)]
            for piece in pieces:
                piece = piece.strip(" ,.;:-\n\t")
                if VALIDATORS[label](piece):
                    seen[label].setdefault(piece.lower(), piece)

        # Backup: company names by suffix (Sdn Bhd, Pte Ltd, Inc, PT ...)
        for text in _company_names(chunk):
            if _valid_org(text):
                seen["ORGANIZATION"].setdefault(text.lower(), text)

        # Backup: addresses by their postcode line
        for start, end in _address_anchors(chunk):
            text = _expand_address(chunk, start, end).strip(" ,.;:-\n\t")
            if _valid_address(text):
                seen["ADDRESS"].setdefault(text.lower(), text)

        for label, text in _pattern_entities(chunk):
            seen[label].setdefault(text.lower(), text)

    result = {label: sorted(items.values()) for label, items in seen.items()}

    if "ADDRESS" in result:
        result["ADDRESS"] = _drop_fragments(result["ADDRESS"])
    for label in ("ORGANIZATION", "PERSON", "ADDRESS", "LOCATION"):
        if label in result:
            result[label] = _drop_substrings(result[label])
    if "LOCATION" in result and "ADDRESS" in result:
        addresses = " ".join(result["ADDRESS"]).lower()
        result["LOCATION"] = [l for l in result["LOCATION"] if l.lower() not in addresses]

    return {label: items for label, items in result.items() if items}


# ---------- Custom entities ----------
def extract_custom_entities(
    chunks: list[str], labels: list[str], threshold: float = 0.5
) -> dict[str, list[str]]:
    labels = [l.strip() for l in labels if l.strip()]
    if not labels:
        return {}

    model = _get_gliner()
    found = {label: {} for label in labels}

    for chunk in chunks:
        for ent in model.predict_entities(_model_view(chunk), labels, threshold=threshold):
            start, end = ent.get("start"), ent.get("end")
            text = chunk[start:end] if start is not None else ent["text"]
            found[ent["label"]].setdefault(text.lower(), text.strip())

    return {label: sorted(v.values()) for label, v in found.items() if v}