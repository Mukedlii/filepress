"""Pure file-conversion functions for FilePress.

Every function takes input path(s) and an output path, does one job, and
raises ConversionError on failure. No Telegram code lives here, so these
functions are unit-testable in isolation.
"""
from __future__ import annotations

import os
import subprocess

from PIL import Image

try:  # HEIC/HEIF support (iPhone photos) when the wheel is installed.
    from pillow_heif import register_heif_opener

    register_heif_opener()
    HEIC_SUPPORTED = True
except Exception:  # pragma: no cover - depends on environment
    HEIC_SUPPORTED = False

try:  # Background removal (rembg + onnxruntime) when installed.
    import rembg  # noqa: F401

    REMBG_SUPPORTED = True
except Exception:  # pragma: no cover - depends on environment
    REMBG_SUPPORTED = False

try:  # PDF -> DOCX (pdf2docx) when installed.
    import pdf2docx  # noqa: F401

    PDF2DOCX_SUPPORTED = True
except Exception:  # pragma: no cover - depends on environment
    PDF2DOCX_SUPPORTED = False

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tif", ".tiff"}
if HEIC_SUPPORTED:
    IMAGE_EXTS |= {".heic", ".heif"}


class ConversionError(Exception):
    pass


def _open_rgb(path: str) -> Image.Image:
    img = Image.open(path)
    img.load()
    if img.mode in ("RGBA", "LA", "P"):
        bg = Image.new("RGB", img.size, (255, 255, 255))
        alpha = img.convert("RGBA").split()[3]
        bg.paste(img.convert("RGBA"), mask=alpha)
        return bg
    return img.convert("RGB")


def image_to_pdf(image_paths: list[str], out_path: str) -> str:
    """One image -> one-page PDF; many images -> one multi-page PDF."""
    if not image_paths:
        raise ConversionError("no images given")
    pages = [_open_rgb(p) for p in image_paths]
    try:
        pages[0].save(
            out_path, "PDF", save_all=True, append_images=pages[1:], resolution=150.0
        )
    finally:
        for p in pages:
            p.close()
    return out_path


def convert_image_format(in_path: str, out_path: str, fmt: str) -> str:
    """fmt is 'jpg' or 'png'. Handles HEIC/WebP/etc. inputs via Pillow."""
    fmt = fmt.lower()
    if fmt in ("jpg", "jpeg"):
        img = _open_rgb(in_path)
        img.save(out_path, "JPEG", quality=92)
    elif fmt == "png":
        img = Image.open(in_path)
        img.load()
        img.save(out_path, "PNG")
    else:
        raise ConversionError(f"unsupported target format: {fmt}")
    return out_path


def compress_image(
    in_path: str, out_path: str, max_dim: int = 1600, quality: int = 70
) -> str:
    """Downscale to max_dim on the long edge and re-encode as JPEG."""
    img = _open_rgb(in_path)
    img.thumbnail((max_dim, max_dim), Image.LANCZOS)
    img.save(out_path, "JPEG", quality=quality, optimize=True)
    return out_path


def pdf_page_count(path: str) -> int:
    from pypdf import PdfReader

    return len(PdfReader(path).pages)


def merge_pdfs(paths: list[str], out_path: str) -> str:
    if len(paths) < 2:
        raise ConversionError("need at least 2 PDFs to merge")
    from pypdf import PdfReader, PdfWriter

    writer = PdfWriter()
    for p in paths:
        reader = PdfReader(p)
        for page in reader.pages:
            writer.add_page(page)
    with open(out_path, "wb") as fh:
        writer.write(fh)
    return out_path


def split_pdf_first_n(in_path: str, out_path: str, n: int) -> str:
    from pypdf import PdfReader, PdfWriter

    reader = PdfReader(in_path)
    total = len(reader.pages)
    if n < 1:
        raise ConversionError("n must be >= 1")
    n = min(n, total)
    writer = PdfWriter()
    for i in range(n):
        writer.add_page(reader.pages[i])
    with open(out_path, "wb") as fh:
        writer.write(fh)
    return out_path


def pdf_to_jpgs(
    in_path: str, out_dir: str, max_pages: int = 10, dpi: int = 150
) -> list[str]:
    """Render up to max_pages pages of a PDF to JPG files. Returns paths."""
    import pymupdf

    os.makedirs(out_dir, exist_ok=True)
    doc = pymupdf.open(in_path)
    try:
        count = min(len(doc), max_pages)
        zoom = dpi / 72.0
        matrix = pymupdf.Matrix(zoom, zoom)
        out: list[str] = []
        for i in range(count):
            pix = doc.load_page(i).get_pixmap(matrix=matrix)
            dest = os.path.join(out_dir, f"page-{i + 1}.jpg")
            pix.save(dest)
            out.append(dest)
        return out
    finally:
        doc.close()


def _run_ffmpeg(args: list[str]) -> None:
    proc = subprocess.run(
        ["ffmpeg", "-y", "-v", "error", *args],
        capture_output=True,
        text=True,
        timeout=600,
    )
    if proc.returncode != 0:
        raise ConversionError(f"ffmpeg failed: {proc.stderr.strip()[:300]}")


def ffmpeg_available() -> bool:
    try:
        proc = subprocess.run(
            ["ffmpeg", "-version"], capture_output=True, timeout=10
        )
        return proc.returncode == 0
    except Exception:
        return False


def video_to_mp3(in_path: str, out_path: str) -> str:
    _run_ffmpeg(["-i", in_path, "-vn", "-codec:a", "libmp3lame", "-q:a", "4", out_path])
    return out_path


def pdf_to_docx(in_path: str, out_path: str) -> str:
    """Convert a PDF to .docx with pdf2docx (PyMuPDF-based layout rebuild).

    Note: LibreOffice headless cannot do this conversion — a PDF loads
    as a Draw document there, and Draw has no DOCX export filter
    (verified: "Error: no export filter for ...docx found").
    """
    if not PDF2DOCX_SUPPORTED:
        raise ConversionError("PDF to Word is not available")
    from pdf2docx import Converter

    converter = Converter(in_path)
    try:
        converter.convert(out_path)
    except Exception as exc:
        raise ConversionError(f"PDF to Word failed: {exc}") from exc
    finally:
        converter.close()
    if not os.path.exists(out_path) or os.path.getsize(out_path) == 0:
        raise ConversionError("PDF to Word produced no output")
    return out_path


def tesseract_available() -> bool:
    try:
        proc = subprocess.run(
            ["tesseract", "--version"], capture_output=True, timeout=10
        )
        return proc.returncode == 0
    except Exception:
        return False


def image_to_text(in_path: str, lang: str = "eng") -> str:
    """OCR an image with tesseract; returns the extracted text."""
    proc = subprocess.run(
        ["tesseract", in_path, "stdout", "-l", lang],
        capture_output=True,
        text=True,
        timeout=300,
    )
    if proc.returncode != 0:
        raise ConversionError(f"tesseract failed: {proc.stderr.strip()[:300]}")
    return proc.stdout.strip()


def image_to_text_file(in_path: str, out_path: str) -> str:
    """OCR an image and write the text to out_path (.txt)."""
    text = image_to_text(in_path)
    if not text:
        raise ConversionError("no readable text found in that image")
    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write(text + "\n")
    return out_path


# Background removal model: full u2net. Measured on this VM (640x480):
# u2net warm run ~3.2 s, u2netp ~1.5 s — u2net's better cutout quality
# is worth the extra ~2 s. Model downloads once on first use.
REMBG_MODEL = "u2net"
_rembg_session = None


def _get_rembg_session():
    global _rembg_session
    if _rembg_session is None:
        from rembg import new_session

        _rembg_session = new_session(REMBG_MODEL)
    return _rembg_session


def remove_background(in_path: str, out_path: str) -> str:
    """Remove the background with rembg; writes an RGBA PNG to out_path."""
    if not REMBG_SUPPORTED:
        raise ConversionError("background removal is not available")
    from rembg import remove

    with open(in_path, "rb") as fh:
        data = fh.read()
    result = remove(data, session=_get_rembg_session())
    with open(out_path, "wb") as fh:
        fh.write(result)
    return out_path


def compress_video(in_path: str, out_path: str) -> str:
    _run_ffmpeg(
        [
            "-i",
            in_path,
            "-vf",
            "scale='min(1280,iw)':-2",
            "-c:v",
            "libx264",
            "-crf",
            "28",
            "-preset",
            "veryfast",
            "-c:a",
            "aac",
            "-b:a",
            "96k",
            "-movflags",
            "+faststart",
            out_path,
        ]
    )
    return out_path
