"""E-book -> A5 PDF conversion for FilePress.

Pipeline per format:
  EPUB      -> parsed directly (spine order, images as data URIs)
  FB2       -> parsed directly (FictionBook XML -> HTML)
  MOBI/AZW/AZW3 -> Calibre ebook-convert to a temp EPUB, then as EPUB
  CBZ       -> comic pages placed one per A5 page

All text formats render through the same WeasyPrint layout proven on
2026-12-25 (A5, serif 11pt, chapter page breaks, cover page, page
numbers). Raises convert.ConversionError on any failure; DRM-protected
Kindle files fail in Calibre and surface as a clear message.

Heavy imports (ebooklib, weasyprint) are lazy, like rembg/pdf2docx in
convert.py, so bot startup stays fast.
"""
from __future__ import annotations

import base64
import importlib.util
import os
import shutil
import subprocess
import tempfile
import zipfile

from . import convert

EBOOK_EXTS = {".epub", ".mobi", ".azw", ".azw3", ".fb2", ".cbz"}
CALIBRE_EXTS = {".mobi", ".azw", ".azw3"}

EBOOK_SUPPORTED = (
    importlib.util.find_spec("ebooklib") is not None
    and importlib.util.find_spec("weasyprint") is not None
    and importlib.util.find_spec("bs4") is not None
)

_QT_LIB_DIR = os.path.expanduser(
    "~/workspace/tools/qt-libs/root/usr/lib/x86_64-linux-gnu"
)


def calibre_path() -> str | None:
    """Locate ebook-convert: $CALIBRE_EBOOK_CONVERT, the workspace-local
    install (survives VM swaps), then PATH."""
    env = os.environ.get("CALIBRE_EBOOK_CONVERT")
    if env and os.path.exists(env):
        return env
    local = os.path.expanduser("~/workspace/tools/calibre/ebook-convert")
    if os.path.exists(local):
        return local
    return shutil.which("ebook-convert")


def _calibre_env() -> dict:
    env = dict(os.environ)
    env["QT_QPA_PLATFORM"] = "offscreen"
    if os.path.isdir(_QT_LIB_DIR):
        # The standalone Calibre build needs libEGL/libOpenGL, which this
        # VM lacks system-wide; extracted copies live under ~/workspace.
        env["LD_LIBRARY_PATH"] = (
            _QT_LIB_DIR + os.pathsep + env.get("LD_LIBRARY_PATH", "")
        ).rstrip(os.pathsep)
    return env


def calibre_available() -> bool:
    path = calibre_path()
    if not path:
        return False
    try:
        proc = subprocess.run(
            [path, "--version"], capture_output=True, timeout=30, env=_calibre_env()
        )
        return proc.returncode == 0
    except Exception:
        return False


def supported_exts() -> set[str]:
    """Formats that can actually be converted right now."""
    if not EBOOK_SUPPORTED:
        return set()
    exts = {".epub", ".fb2", ".cbz"}
    if calibre_available():
        exts |= CALIBRE_EXTS
    return exts


# ----------------------------------------------------------------------
# Shared WeasyPrint rendering (the proven 2026-12-25 layout)
# ----------------------------------------------------------------------

def _render_html(body_html: str, title: str, author: str, out_path: str) -> str:
    from weasyprint import CSS, HTML

    html = (
        '<!DOCTYPE html><html><head><meta charset="utf-8">'
        f"<title>{title}</title></head><body>"
        f'<div class="cover"><h1>{title}</h1><p class="author">{author}</p></div>'
        f"{body_html}</body></html>"
    )
    css = CSS(
        string="""
@page { size: A5; margin: 16mm 14mm;
  @bottom-center { content: counter(page); font-size: 9pt; color: #666; } }
body { font-family: serif; font-size: 11pt; line-height: 1.5; text-align: justify; }
.cover { text-align: center; margin-top: 35%; page-break-after: always; }
.cover h1 { font-size: 22pt; line-height: 1.3; }
.cover .author { font-size: 13pt; color: #444; }
.chapter { page-break-before: always; }
img { max-width: 100%; height: auto; }
h1, h2, h3 { text-align: left; page-break-after: avoid; }
p { margin: 0 0 0.6em 0; }
"""
    )
    HTML(string=html).write_pdf(out_path, stylesheets=[css])
    if not os.path.exists(out_path) or os.path.getsize(out_path) == 0:
        raise convert.ConversionError("e-book conversion produced no output")
    return out_path


def _esc(text: str) -> str:
    return (
        text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    )


# ----------------------------------------------------------------------
# EPUB
# ----------------------------------------------------------------------

def _epub_to_pdf(in_path: str, out_path: str) -> str:
    import mimetypes

    from bs4 import BeautifulSoup
    from ebooklib import epub

    try:
        book = epub.read_epub(in_path, options={"ignore_ncx": False})
    except Exception as exc:
        raise convert.ConversionError(f"could not read that EPUB: {exc}") from exc
    titles = book.get_metadata("DC", "title")
    title = _esc(titles[0][0]) if titles else "Ebook"
    creators = book.get_metadata("DC", "creator")
    author = _esc(creators[0][0]) if creators else ""

    items, by_name = {}, {}
    for it in book.get_items():
        items[it.get_id()] = it
        by_name[it.get_name()] = it
        by_name[os.path.basename(it.get_name())] = it

    def img_to_datauri(name: str) -> str:
        it = by_name.get(name) or by_name.get(os.path.basename(name))
        if it is None:
            return name
        mime = it.media_type or mimetypes.guess_type(name)[0] or "image/jpeg"
        return f"data:{mime};base64," + base64.b64encode(it.get_content()).decode()

    chapters = []
    for idref, _linear in book.spine:
        it = items.get(idref)
        if it is None:
            continue
        try:
            soup = BeautifulSoup(it.get_content(), "lxml-xml")
        except Exception:
            soup = BeautifulSoup(it.get_content(), "html.parser")
        body = soup.find("body") or soup
        for img in body.find_all(["img", "image"]):
            src = (
                img.get("src")
                or img.get("{http://www.w3.org/1999/xlink}href")
                or img.get("xlink:href")
            )
            if src and not src.startswith("data:"):
                uri = img_to_datauri(src.split("#")[0])
                if img.name == "image":
                    img.name = "img"
                    img.attrs = {}
                img["src"] = uri
        content = (
            body.decode_contents() if hasattr(body, "decode_contents") else str(body)
        )
        chapters.append(f'<section class="chapter">{content}</section>')
    if not chapters:
        raise convert.ConversionError("no readable chapters found in that EPUB")
    return _render_html("".join(chapters), title, author, out_path)


# ----------------------------------------------------------------------
# FB2 (FictionBook)
# ----------------------------------------------------------------------

_FB2_TAG_MAP = {
    "p": "p",
    "emphasis": "em",
    "strong": "strong",
    "strikethrough": "s",
    "subtitle": "h3",
    "epigraph": "blockquote",
    "cite": "blockquote",
}


def _fb2_node_to_html(node, binaries: dict) -> str:
    from bs4 import NavigableString

    if isinstance(node, NavigableString):
        return _esc(str(node))
    name = node.name.lower() if node.name else ""
    inner = "".join(_fb2_node_to_html(c, binaries) for c in node.children)
    if name == "title":
        return f"<h2>{inner}</h2>"
    if name in _FB2_TAG_MAP:
        tag = _FB2_TAG_MAP[name]
        return f"<{tag}>{inner}</{tag}>"
    if name == "empty-line":
        return "<p>&nbsp;</p>"
    if name == "image":
        href = node.get("{http://www.w3.org/1999/xlink}href") or node.get("href") or ""
        data = binaries.get(href.lstrip("#"))
        if data:
            return f'<img src="{data}" alt=""/>'
        return ""
    if name == "a":
        return inner
    if name in ("stanza", "poem"):
        return f"<p>{inner}</p>"
    if name == "v":
        return inner + "<br/>"
    return inner


def _fb2_to_pdf(in_path: str, out_path: str) -> str:
    from bs4 import BeautifulSoup

    with open(in_path, "rb") as fh:
        soup = BeautifulSoup(fh.read(), "xml")
    root = soup.find("FictionBook") or soup

    binaries = {}
    for b in root.find_all("binary"):
        bid, ctype = b.get("id"), b.get("content-type") or "image/jpeg"
        if bid and b.string:
            binaries[bid] = f"data:{ctype};base64," + "".join(b.string.split())

    title, author = "Ebook", ""
    info = root.find("title-info")
    if info is not None:
        bt = info.find("book-title")
        if bt:
            title = _esc(bt.get_text(strip=True)) or title
        au = info.find("author")
        if au is not None:
            parts = [
                au.find(t).get_text(strip=True)
                for t in ("first-name", "middle-name", "last-name")
                if au.find(t) and au.find(t).get_text(strip=True)
            ]
            author = _esc(" ".join(parts))

    body = root.find("body")
    if body is None:
        raise convert.ConversionError("no book body found in that FB2")
    sections = []
    for child in body.children:
        if getattr(child, "name", None) == "section":
            sections.append(
                '<section class="chapter">'
                + "".join(_fb2_node_to_html(c, binaries) for c in child.children)
                + "</section>"
            )
        elif getattr(child, "name", None) not in (None, "title"):
            sections.append(_fb2_node_to_html(child, binaries))
    if not sections:
        raise convert.ConversionError("no readable chapters found in that FB2")
    return _render_html("".join(sections), title, author, out_path)


# ----------------------------------------------------------------------
# CBZ (comic archive): one image per A5 page
# ----------------------------------------------------------------------

def _cbz_to_pdf(in_path: str, out_path: str) -> str:
    from PIL import Image

    img_exts = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp")
    with zipfile.ZipFile(in_path) as z:
        names = sorted(
            n for n in z.namelist() if n.lower().endswith(img_exts)
        )
        if not names:
            raise convert.ConversionError("no page images found in that CBZ")
        # A5 at 150 dpi = 875 x 1240 px
        pages = []
        for name in names:
            import io

            raw = z.read(name)
            img = Image.open(io.BytesIO(raw))
            img.load()
            img = img.convert("RGB")
            canvas = Image.new("RGB", (875, 1240), (255, 255, 255))
            img.thumbnail((835, 1200), Image.LANCZOS)
            canvas.paste(
                img, ((875 - img.width) // 2, (1240 - img.height) // 2)
            )
            pages.append(canvas)
    try:
        pages[0].save(
            out_path, "PDF", save_all=True, append_images=pages[1:], resolution=150.0
        )
    finally:
        for p in pages:
            p.close()
    return out_path


# ----------------------------------------------------------------------
# MOBI / AZW / AZW3 via Calibre -> EPUB -> proven renderer
# ----------------------------------------------------------------------

def _via_calibre_to_pdf(in_path: str, out_path: str) -> str:
    path = calibre_path()
    if not path:
        raise convert.ConversionError(
            "Kindle format support is not available right now"
        )
    with tempfile.TemporaryDirectory(prefix="filepress-ebook-") as tmp:
        epub_path = os.path.join(tmp, "book.epub")
        proc = subprocess.run(
            [path, in_path, epub_path],
            capture_output=True,
            text=True,
            timeout=900,
            env=_calibre_env(),
        )
        if proc.returncode != 0 or not os.path.exists(epub_path):
            tail = (proc.stderr or proc.stdout or "").strip()[-200:]
            raise convert.ConversionError(
                "could not convert that Kindle file "
                f"(it may be DRM-protected or damaged): {tail}"
            )
        return _epub_to_pdf(epub_path, out_path)


# ----------------------------------------------------------------------

def ebook_to_pdf(in_path: str, out_path: str) -> str:
    """Convert one e-book file to an A5 PDF. Raises ConversionError."""
    ext = os.path.splitext(in_path)[1].lower()
    if ext not in EBOOK_EXTS:
        raise convert.ConversionError(f"unsupported e-book format: {ext or '(none)'}")
    if not EBOOK_SUPPORTED:
        raise convert.ConversionError("e-book conversion is not available right now")
    if ext == ".epub":
        return _epub_to_pdf(in_path, out_path)
    if ext == ".fb2":
        return _fb2_to_pdf(in_path, out_path)
    if ext == ".cbz":
        return _cbz_to_pdf(in_path, out_path)
    return _via_calibre_to_pdf(in_path, out_path)
