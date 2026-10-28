import logging
import os
import re

import cv2
import docx
import numpy as np
import openpyxl
import pdfplumber
import pytesseract
from pdf2image import convert_from_path
from PIL import Image

logger = logging.getLogger(__name__)

#tesseract settings
TESSDATA_DIR = os.path.abspath("tessdata").replace("\\", "/")
SUPPORTED = {"pdf", "docx", "xlsx", "txt", "png", "jpg", "jpeg", "tiff"}
MIN_TEXT_CHARS = 30  #fewer characters than this on a PDF page will be treat as scan
USE_TEXT_FLOW = True  #read PDF text in stream order, so columns stay separate


#image cleaning
def preprocess_image(image: Image.Image) -> Image.Image:
    img = np.array(image.convert("L"))

    #enlarge small images
    if img.shape[1] < 2000:
        scale = 2000 / img.shape[1]
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

    #remove noise
    img = cv2.medianBlur(img, 3)

    #grayscale
    img = cv2.adaptiveThreshold(
        img, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 41, 15
    )

    #straighten tilted/rotated page
    coords = np.column_stack(np.where(img < 128))
    if len(coords) > 100:
        angle = cv2.minAreaRect(coords)[-1]
        angle = -(90 + angle) if angle < -45 else -angle
        if abs(angle) > 0.5:
            h, w = img.shape
            matrix = cv2.getRotationMatrix2D((w // 2, h // 2), angle, 1.0)
            img = cv2.warpAffine(
                img, matrix, (w, h),
                flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE,
            )

    return Image.fromarray(img)

#ocr
def run_ocr(image: Image.Image) -> str:
    candidates = [preprocess_image(image), image.convert("L")]
    page_modes = ["--psm 3", "--psm 6"]

    best_img, best_config, best_conf = None, None, -1.0
    for img in candidates:
        for psm in page_modes:
            config = f"--tessdata-dir {TESSDATA_DIR} --oem 1 {psm}"
            data = pytesseract.image_to_data(
                img, config=config, output_type=pytesseract.Output.DICT
            )
            confs = [
                float(c) for c, t in zip(data["conf"], data["text"])
                if float(c) >= 0 and t.strip()
            ]
            if confs and sum(confs) / len(confs) > best_conf:
                best_conf = sum(confs) / len(confs)
                best_img, best_config = img, config

    if best_img is None:
        return ""
    logger.info("OCR confidence: %.1f (%s)", best_conf, best_config)
    return pytesseract.image_to_string(best_img, config=best_config)


#clean ocr output
def clean_text(text: str) -> str:
    text = re.sub(r"-\n(\w)", r"\1", text)   #join words split across lines
    text = re.sub(r"[ \t]+", " ", text)      #collapse repeated spaces
    text = re.sub(r"\n{3,}", "\n\n", text)   #collapse blank lines
    return text.strip()


def extract_text(path: str) -> str:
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
        return clean_text(run_ocr(Image.open(path)))

    raise ValueError(f"Unsupported file type: .{ext}")


def _extract_pdf(path: str) -> str:
    pages = []
    with pdfplumber.open(path) as pdf:
        for i, page in enumerate(pdf.pages):
            text = page.extract_text(use_text_flow=USE_TEXT_FLOW) or ""
            if len(text.strip()) < MIN_TEXT_CHARS:
                logger.info("Page %d has no text layer, using OCR", i + 1)
                image = convert_from_path(
                    path, dpi=300, first_page=i + 1, last_page=i + 1
                )[0]
                text = clean_text(run_ocr(image))
            pages.append(text)
    return "\n".join(pages)


def _extract_docx(path: str) -> str:
    document = docx.Document(path)
    parts = [p.text for p in document.paragraphs if p.text.strip()]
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