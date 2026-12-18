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
