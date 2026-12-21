"""Turn the shared editor's HTML into a Word document.

Covers what the editor can produce: paragraphs, headings, alignment, bold /
italic / underline / strikethrough / inline code, text colour, font size,
highlight, links, bullet and numbered lists, quotes, code blocks, horizontal
rules, line breaks, images and tables.
"""
import io
import re
from html.parser import HTMLParser

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

HEADINGS = {"h1": "Heading 1", "h2": "Heading 2", "h3": "Heading 3", "h4": "Heading 4", "h5": "Heading 5", "h6": "Heading 6"}
INLINE = {"strong": "b", "b": "b", "em": "i", "i": "i", "u": "u", "s": "s", "strike": "s", "del": "s", "code": "code", "a": "link"}
ALIGN = {
    "left": WD_ALIGN_PARAGRAPH.LEFT,
    "center": WD_ALIGN_PARAGRAPH.CENTER,
    "right": WD_ALIGN_PARAGRAPH.RIGHT,
    "justify": WD_ALIGN_PARAGRAPH.JUSTIFY,
}
MAX_IMAGE_WIDTH = Inches(6)


def _css(style: str | None) -> dict:
    out = {}
    for part in (style or "").split(";"):
        if ":" in part:
            key, value = part.split(":", 1)
            out[key.strip().lower()] = value.strip()
    return out


def _hex(color: str | None) -> str | None:
    """'#1a2b3c', '#abc' or 'rgb(1, 2, 3)' -> '1A2B3C'."""
    if not color:
        return None
    color = color.strip().lower()
    m = re.fullmatch(r"#([0-9a-f]{6})", color)
    if m:
        return m.group(1).upper()
    m = re.fullmatch(r"#([0-9a-f]{3})", color)
    if m:
        return "".join(ch * 2 for ch in m.group(1)).upper()
    m = re.fullmatch(r"rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*[\d.]+)?\)", color)
    if m:
        return "".join(f"{min(int(v), 255):02X}" for v in m.groups())
    return None


def _font_size(value: str | None) -> float | None:
    m = re.fullmatch(r"([\d.]+)\s*(px|pt)", (value or "").strip().lower())
    if not m:
        return None
    size = float(m.group(1))
    return round(size * 0.75, 1) if m.group(2) == "px" else size


class _Parser(HTMLParser):
    """Reads the HTML into a simple list of blocks (paragraphs, images and tables)."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root: list = []
        self.containers = [self.root]   #where new blocks go (the page or a table cell)
        self.inline: list = []          #open formats: "b", "i", ... or ("color", hex) / ("size", pt) / ("bg", hex)
        self.inline_tags: list = []     #(tag, number of formats it opened), to close them again
        self.lists: list[str] = []
        self.quote = 0
        self.pre = 0
        self.block = None
        self.li_fresh = False   #the next paragraph is the first one of a list item
        self.tables: list[dict] = []

    #blocks
    def _style(self, tag: str) -> str | None:
        if tag in HEADINGS:
            return HEADINGS[tag]
        if self.pre:
            return "No Spacing"
        if self.lists and self.li_fresh:
            depth = min(len(self.lists), 3)
            base = "List Number" if self.lists[-1] == "ol" else "List Bullet"
            return base if depth == 1 else f"{base} {depth}"
        if self.quote:
            return "Quote"
        return None

    def _open_block(self, tag: str = "p", align: str | None = None) -> dict:
        self.block = {"kind": "p", "style": self._style(tag), "runs": [], "align": align}
        self.li_fresh = False
        self.containers[-1].append(self.block)
        return self.block

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        css = _css(attrs.get("style"))
        if tag in ("p", "pre") or tag in HEADINGS:
            if tag == "pre":
                self.pre += 1
            self._open_block(tag, css.get("text-align"))
        elif tag == "li":
            self.li_fresh = True
            self.block = None
        elif tag in ("ul", "ol"):
            self.lists.append(tag)
            self.block = None
        elif tag == "blockquote":
            self.quote += 1
            self.block = None
        elif tag == "br":
            (self.block or self._open_block())["runs"].append(("\n", ()))
        elif tag == "hr":
            self.containers[-1].append({"kind": "hr"})
            self.block = None
        elif tag == "div" and "data-page-break" in attrs:
            self.containers[-1].append({"kind": "pagebreak"})
            self.block = None
        elif tag == "img" and attrs.get("src"):
            self.containers[-1].append({"kind": "img", "src": attrs["src"]})
            self.block = None
        elif tag == "table":
            self.tables.append({"rows": []})
            self.block = None
        elif tag == "tr" and self.tables:
            self.tables[-1]["rows"].append([])
        elif tag in ("td", "th") and self.tables and self.tables[-1]["rows"]:
            span = attrs.get("colspan") or "1"
            cell = {"blocks": [], "header": tag == "th", "colspan": int(span) if span.isdigit() else 1}
            self.tables[-1]["rows"][-1].append(cell)
            self.containers.append(cell["blocks"])
            self.block = None
        elif tag in INLINE or tag in ("span", "mark"):
            opened = []
            if tag in INLINE:
                opened.append(INLINE[tag])
            if css.get("color") and _hex(css["color"]):
                opened.append(("color", _hex(css["color"])))
            if _font_size(css.get("font-size")):
                opened.append(("size", _font_size(css["font-size"])))
            if tag == "mark":
                opened.append(("bg", _hex(attrs.get("data-color") or css.get("background-color")) or "FFF59D"))
            elif css.get("background-color") and _hex(css["background-color"]):
                opened.append(("bg", _hex(css["background-color"])))
            self.inline.extend(opened)
            self.inline_tags.append((tag, len(opened)))

    def handle_endtag(self, tag):
        if tag in ("p", "pre") or tag in HEADINGS:
            if tag == "pre":
                self.pre = max(0, self.pre - 1)
            self.block = None
        elif tag == "li":
            self.li_fresh = False
            self.block = None
        elif tag in ("ul", "ol") and self.lists:
            self.lists.pop()
            self.block = None
        elif tag == "blockquote":
            self.quote = max(0, self.quote - 1)
            self.block = None
        elif tag in ("td", "th") and len(self.containers) > 1:
            self.containers.pop()
            self.block = None
        elif tag == "table" and self.tables:
            table = self.tables.pop()
            if any(table["rows"]):
                self.containers[-1].append({"kind": "table", "rows": [r for r in table["rows"] if r]})
            self.block = None
        elif tag in INLINE or tag in ("span", "mark"):
            #close the most recent matching tag and the formats it opened
            for i in range(len(self.inline_tags) - 1, -1, -1):
                if self.inline_tags[i][0] == tag:
                    count = self.inline_tags.pop(i)[1]
                    if count:
                        del self.inline[len(self.inline) - count:]
                    break

    def handle_data(self, data):
        if not self.pre:
            if not data.strip() and self.block is None:
                return   #whitespace between tags
            data = re.sub(r"\s+", " ", data)   #collapse like a browser, keeping spaces between words
        (self.block or self._open_block())["runs"].append((data, tuple(self.inline)))


def _shade(run, fill: str) -> None:
    """Highlight a run with any colour (Word's own highlight only has 16)."""
    rpr = run._element.get_or_add_rPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    rpr.append(shd)


def _add_paragraph(target, block: dict, styles: set[str], header: bool = False):
    style = block["style"] if block["style"] in styles else None
    para = target.add_paragraph(style=style)
    if block.get("align") in ALIGN:
        para.alignment = ALIGN[block["align"]]
    for text, flags in block["runs"]:
        parts = text.split("\n")
        for i, part in enumerate(parts):
            if i:
                para.add_run().add_break()
            if not part:
                continue
            run = para.add_run(part)
            run.bold = ("b" in flags or header) or None
            run.italic = "i" in flags or None
            run.underline = ("u" in flags or "link" in flags) or None
            run.font.strike = "s" in flags or None
            if "link" in flags:
                run.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)
            if "code" in flags or block["style"] == "No Spacing":
                run.font.name = "Consolas"
                run.font.size = Pt(10)
            for flag in flags:
                if isinstance(flag, tuple):
                    kind, value = flag
                    if kind == "color":
                        run.font.color.rgb = RGBColor.from_string(value)
                    elif kind == "size":
                        run.font.size = Pt(value)
                    elif kind == "bg":
                        _shade(run, value)


def _add_image(target, src: str, resolve_image) -> None:
    data = resolve_image(src) if resolve_image else None
    if not data:
        target.add_paragraph("[image]")
        return
    try:
        from PIL import Image
        with Image.open(io.BytesIO(data)) as img:
            width_px = img.width
            if img.format not in ("PNG", "JPEG", "GIF", "BMP"):   #e.g. WebP: Word cannot show it
                buf = io.BytesIO()
                img.convert("RGBA").save(buf, "PNG")
                data = buf.getvalue()
        width = min(MAX_IMAGE_WIDTH, Inches(width_px / 96))
        para = target.add_paragraph()
        para.add_run().add_picture(io.BytesIO(data), width=width)
    except Exception:
        target.add_paragraph("[image]")


def _render(target, blocks: list, styles: set[str], resolve_image, header: bool = False) -> None:
    for block in blocks:
        if block["kind"] == "p":
            _add_paragraph(target, block, styles, header)
        elif block["kind"] == "hr":
            target.add_paragraph("_" * 40)
        elif block["kind"] == "pagebreak":
            target.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
        elif block["kind"] == "img":
            _add_image(target, block["src"], resolve_image)
        elif block["kind"] == "table":
            rows = block["rows"]
            cols = max(sum(c["colspan"] for c in r) for r in rows)
            table = target.add_table(rows=len(rows), cols=cols)
            if "Table Grid" in styles:
                table.style = "Table Grid"
            for r, row in enumerate(rows):
                c = 0
                for cell_data in row:
                    if c >= cols:
                        break
                    cell = table.cell(r, c)
                    end = min(c + cell_data["colspan"], cols) - 1
                    if end > c:
                        cell = cell.merge(table.cell(r, end))
                    empty = cell.paragraphs[0]
                    _render(cell, cell_data["blocks"], styles, resolve_image, cell_data["header"])
                    if cell_data["blocks"] and len(cell.paragraphs) > 1:
                        empty._element.getparent().remove(empty._element)
                    c = end + 1


def html_to_docx(html: str, resolve_image=None) -> bytes:
    """resolve_image(src) -> image bytes or None, for <img> tags."""
    parser = _Parser()
    parser.feed(html or "")
    parser.close()
    document = Document()
    styles = {s.name for s in document.styles}
    _render(document, parser.root, styles, resolve_image)
    out = io.BytesIO()
    document.save(out)
    return out.getvalue()
