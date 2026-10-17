import pdfplumber
import docx
import openpyxl
import pytesseract
from pdf2image import convert_from_path
from PIL import Image

SUPPORTED = {"pdf", "docx", "xlsx", "txt", "png", "jpg", "jpeg", "tiff"}


def extract_text(path: str) -> str:
    """Return the plain text of a file. Uses OCR for scanned content."""
    ext = path.lower().rsplit(".", 1)[-1]

    if ext == "pdf":
        return _extract_pdf(path)
    if ext == "docx":
        return _extract_docx(path)
    if ext == "xlsx":
        return _extract_xlsx(path)
    if ext == "txt":
        with open(path, encoding="utf-8", errors="ignore") as f:
            return f.read()
    if ext in {"png", "jpg", "jpeg", "tiff"}:
        return pytesseract.image_to_string(Image.open(path))

    raise ValueError(f"Unsupported file type: .{ext}")


def _extract_pdf(path: str) -> str:
    pages = []
    with pdfplumber.open(path) as pdf:
        for i, page in enumerate(pdf.pages):
            text = page.extract_text() or ""
            # Very little text on the page -> probably a scan, so use OCR
            if len(text.strip()) < 30:
                image = convert_from_path(path, first_page=i + 1, last_page=i + 1)[0]
                text = pytesseract.image_to_string(image)
            pages.append(text)
    return "\n".join(pages)


def _extract_docx(path: str) -> str:
    document = docx.Document(path)
    parts = [p.text for p in document.paragraphs if p.text.strip()]
    # Include text inside tables too
    for table in document.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text.strip() for cell in row.cells))
    return "\n".join(parts)


def _extract_xlsx(path: str) -> str:
    workbook = openpyxl.load_workbook(path, data_only=True)
    rows = []
    for sheet in workbook:
        rows.append(f"[Sheet: {sheet.title}]")
        for row in sheet.iter_rows(values_only=True):
            line = " ".join(str(c) for c in row if c is not None)
            if line.strip():
                rows.append(line)
    return "\n".join(rows)