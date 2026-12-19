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


if __name__ == "__main__":
    print(make())
