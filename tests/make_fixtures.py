"""Generate test fixtures (idempotent): images, PDFs, a tiny video."""
from __future__ import annotations

import os
import subprocess

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, "fixtures")


def make() -> str:
    os.makedirs(FIX, exist_ok=True)
    # Images
    Image.new("RGB", (800, 600), (200, 60, 60)).save(os.path.join(FIX, "red.jpg"), "JPEG")
    img = Image.new("RGBA", (500, 400), (60, 200, 60, 128))
    img.save(os.path.join(FIX, "green-alpha.png"), "PNG")
    Image.new("RGB", (640, 480), (60, 60, 200)).save(os.path.join(FIX, "blue.webp"), "WEBP")
    Image.new("RGB", (3000, 2000), (120, 120, 120)).save(os.path.join(FIX, "big.jpg"), "JPEG", quality=95)

    # PDFs with known page counts
    import pymupdf

    for name, pages in (("doc5.pdf", 5), ("doc3.pdf", 3)):
        doc = pymupdf.open()
        for i in range(pages):
            page = doc.new_page()
            page.insert_text((72, 72), f"{name} page {i + 1}")
        doc.save(os.path.join(FIX, name))
        doc.close()

    # OCR fixture: known text rendered on white
    from PIL import ImageDraw, ImageFont

    try:
        font = ImageFont.truetype(
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 46
        )
    except Exception:
        font = ImageFont.load_default()
    ocr = Image.new("RGB", (1100, 320), (255, 255, 255))
    draw = ImageDraw.Draw(ocr)
    draw.text((40, 50), "Hello FilePress", fill=(0, 0, 0), font=font)
    draw.text((40, 150), "OCR test 2026 works", fill=(0, 0, 0), font=font)
    ocr.save(os.path.join(FIX, "ocr-text.png"), "PNG")

    # Background-removal fixture: dark person-like silhouette, centered,
    # on a light photo-style backdrop (sky band + ground band).
    scene = Image.new("RGB", (640, 480), (205, 224, 242))
    draw = ImageDraw.Draw(scene)
    draw.rectangle([0, 350, 640, 480], fill=(168, 190, 158))
    draw.ellipse([272, 80, 368, 176], fill=(38, 38, 48))      # head
    draw.rectangle([252, 172, 388, 372], fill=(38, 38, 48))   # body
    scene.save(os.path.join(FIX, "portrait.jpg"), "JPEG", quality=92)

    # E-book fixtures (sample book: 3 short chapters, same text in every
    # format). Optional: skipped silently when ebooklib/Calibre are absent.
    _make_ebook_fixtures()

    # Tiny video with audio (2s test pattern) for ffmpeg paths
    video = os.path.join(FIX, "clip.mp4")
    if not os.path.exists(video):
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error",
             "-f", "lavfi", "-i", "testsrc=duration=2:size=320x240:rate=10",
             "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
             "-c:v", "libx264", "-c:a", "aac", "-shortest", video],
            check=True,
        )
    return FIX


_PARAS = [
    "The quick brown fox jumps over the lazy dog. This sample book exists "
    "to prove that FilePress can turn an e-book into a clean A5 PDF.",
    "Every format in this test carries the same three short chapters, so "
    "the page counts of the resulting PDFs can be compared across formats.",
    "If you can read this sentence in the PDF, the text layer survived "
    "the conversion, which is the whole point of the exercise.",
]


def _make_ebook_fixtures() -> None:
    import zipfile

    epub_path = os.path.join(FIX, "sample.epub")
    if not os.path.exists(epub_path):
        try:
            from ebooklib import epub

            book = epub.EpubBook()
            book.set_identifier("filepress-sample-1")
            book.set_title("FilePress Sample Book")
            book.set_language("en")
            book.add_author("FilePress Test")
            chapters = []
            for i in range(3):
                ch = epub.EpubHtml(
                    title=f"Chapter {i + 1}", file_name=f"chap_{i + 1}.xhtml", lang="en"
                )
                ch.content = f"<h1>Chapter {i + 1}</h1>" + "".join(
                    f"<p>{p}</p>" for p in _PARAS
                )
                book.add_item(ch)
                chapters.append(ch)
            book.toc = chapters
            book.spine = ["nav"] + chapters
            book.add_item(epub.EpubNcx())
            book.add_item(epub.EpubNav())
            epub.write_epub(epub_path, book)
        except Exception:
            pass

    fb2_path = os.path.join(FIX, "sample.fb2")
    if not os.path.exists(fb2_path):
        paras = "\n".join(f"<p>{p}</p>" for p in _PARAS)
        sections = "\n".join(
            f"<section><title><p>Chapter {i + 1}</p></title>{paras}</section>"
            for i in range(3)
        )
        fb2 = (
            '<?xml version="1.0" encoding="utf-8"?>\n'
            '<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" '
            'xmlns:l="http://www.w3.org/1999/xlink"><description><title-info>'
            "<genre>prose</genre><author><first-name>FilePress</first-name>"
            "<last-name>Test</last-name></author>"
            "<book-title>FilePress Sample Book</book-title><lang>en</lang>"
            f"</title-info></description><body>{sections}</body></FictionBook>"
        )
        with open(fb2_path, "w", encoding="utf-8") as fh:
            fh.write(fb2)

    cbz_path = os.path.join(FIX, "sample.cbz")
    if not os.path.exists(cbz_path):
        with zipfile.ZipFile(cbz_path, "w", zipfile.ZIP_DEFLATED) as z:
            for i, color in enumerate([(200, 80, 80), (80, 200, 80), (80, 80, 200)]):
                page = Image.new("RGB", (800, 1100), color)
                p = os.path.join(FIX, f"_cbz_{i + 1}.png")
                page.save(p, "PNG")
                z.write(p, f"page-{i + 1}.png")
                os.remove(p)

    # Kindle formats via Calibre, when available (same helper the bot uses).
    try:
        import sys

        sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        from bot import ebook as _ebook

        conv = _ebook.calibre_path()
        if conv and os.path.exists(epub_path):
            import subprocess

            for name in ("sample.mobi", "sample.azw3"):
                dest = os.path.join(FIX, name)
                if not os.path.exists(dest):
                    subprocess.run(
                        [conv, epub_path, dest],
                        capture_output=True, timeout=300, env=_ebook._calibre_env(),
                    )
            azw = os.path.join(FIX, "sample.azw")
            mobi = os.path.join(FIX, "sample.mobi")
            if not os.path.exists(azw) and os.path.exists(mobi):
                import shutil

                shutil.copyfile(mobi, azw)
    except Exception:
        pass


if __name__ == "__main__":
    print(make())
