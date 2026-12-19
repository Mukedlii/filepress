import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import make_fixtures  # noqa: E402
from bot import convert  # noqa: E402
from PIL import Image  # noqa: E402

FIX = make_fixtures.make()


class ConvertTests(unittest.TestCase):
    def setUp(self):
        self.out = tempfile.mkdtemp(prefix="fp-test-")

    def p(self, name):
        return os.path.join(self.out, name)

    def test_image_to_pdf_single(self):
        out = convert.image_to_pdf([os.path.join(FIX, "red.jpg")], self.p("one.pdf"))
        self.assertEqual(convert.pdf_page_count(out), 1)

    def test_images_to_pdf_multi(self):
        srcs = [os.path.join(FIX, n) for n in ("red.jpg", "green-alpha.png", "blue.webp")]
        out = convert.image_to_pdf(srcs, self.p("multi.pdf"))
        self.assertEqual(convert.pdf_page_count(out), 3)

    def test_png_with_alpha_to_jpg(self):
        out = convert.convert_image_format(os.path.join(FIX, "green-alpha.png"), self.p("a.jpg"), "jpg")
        with Image.open(out) as img:
            self.assertEqual(img.format, "JPEG")
            self.assertEqual(img.mode, "RGB")

    def test_jpg_to_png(self):
        out = convert.convert_image_format(os.path.join(FIX, "red.jpg"), self.p("a.png"), "png")
        with Image.open(out) as img:
            self.assertEqual(img.format, "PNG")

    def test_webp_to_jpg(self):
        out = convert.convert_image_format(os.path.join(FIX, "blue.webp"), self.p("b.jpg"), "jpg")
        with Image.open(out) as img:
            self.assertEqual(img.format, "JPEG")

    def test_compress_shrinks_dimensions_and_size(self):
        src = os.path.join(FIX, "big.jpg")
        out = convert.compress_image(src, self.p("small.jpg"))
        with Image.open(out) as img:
            self.assertLessEqual(max(img.size), 1600)
        self.assertLess(os.path.getsize(out), os.path.getsize(src))

    def test_merge_pdfs_page_count(self):
        out = convert.merge_pdfs(
            [os.path.join(FIX, "doc5.pdf"), os.path.join(FIX, "doc3.pdf")], self.p("m.pdf")
        )
        self.assertEqual(convert.pdf_page_count(out), 8)

    def test_split_first_n(self):
        out = convert.split_pdf_first_n(os.path.join(FIX, "doc5.pdf"), self.p("s.pdf"), 2)
        self.assertEqual(convert.pdf_page_count(out), 2)

    def test_split_caps_at_total(self):
        out = convert.split_pdf_first_n(os.path.join(FIX, "doc3.pdf"), self.p("s2.pdf"), 10)
        self.assertEqual(convert.pdf_page_count(out), 3)

    def test_pdf_to_jpgs(self):
        pages = convert.pdf_to_jpgs(os.path.join(FIX, "doc5.pdf"), self.p("pages"))
        self.assertEqual(len(pages), 5)
        for pg in pages:
            with Image.open(pg) as img:
                self.assertEqual(img.format, "JPEG")

    def test_pdf_to_jpgs_cap(self):
        pages = convert.pdf_to_jpgs(os.path.join(FIX, "doc5.pdf"), self.p("pages2"), max_pages=3)
        self.assertEqual(len(pages), 3)

    @unittest.skipUnless(convert.PDF2DOCX_SUPPORTED, "pdf2docx not installed")
    def test_pdf_to_docx_text_matches(self):
        import re
        import zipfile

        out = convert.pdf_to_docx(os.path.join(FIX, "doc5.pdf"), self.p("d.docx"))
        with zipfile.ZipFile(out) as z:
            self.assertIsNone(z.testzip())
            xml = z.read("word/document.xml").decode("utf-8")
        text = re.sub(r"<[^>]+>", "", xml)
        self.assertIn("doc5.pdf page 1", text)
        self.assertIn("doc5.pdf page 5", text)

    @unittest.skipUnless(convert.tesseract_available(), "tesseract not available")
    def test_image_to_text_ocr(self):
        text = convert.image_to_text(os.path.join(FIX, "ocr-text.png"))
        self.assertIn("FilePress", text)
        self.assertIn("OCR", text)
        self.assertIn("2026", text)

    @unittest.skipUnless(convert.tesseract_available(), "tesseract not available")
    def test_image_to_text_file(self):
        out = convert.image_to_text_file(os.path.join(FIX, "ocr-text.png"), self.p("t.txt"))
        with open(out, encoding="utf-8") as fh:
            self.assertIn("FilePress", fh.read())

    @unittest.skipUnless(convert.tesseract_available(), "tesseract not available")
    def test_image_to_text_no_text_raises(self):
        with self.assertRaises(convert.ConversionError):
            convert.image_to_text_file(os.path.join(FIX, "red.jpg"), self.p("none.txt"))

    @unittest.skipUnless(convert.REMBG_SUPPORTED, "rembg not installed")
    def test_remove_background_alpha(self):
        out = convert.remove_background(os.path.join(FIX, "portrait.jpg"), self.p("cut.png"))
        with Image.open(out) as img:
            self.assertEqual(img.format, "PNG")
            self.assertEqual(img.mode, "RGBA")
            px = img.load()
            w, h = img.size
            for corner in ((2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3)):
                self.assertEqual(px[corner][3], 0, f"corner {corner} must be transparent")
            self.assertGreater(px[w // 2, h // 2][3], 200, "center must stay opaque")

    @unittest.skipUnless(convert.ffmpeg_available(), "ffmpeg not available")
    def test_video_to_mp3(self):
        out = convert.video_to_mp3(os.path.join(FIX, "clip.mp4"), self.p("a.mp3"))
        with open(out, "rb") as fh:
            head = fh.read(3)
        self.assertTrue(head == b"ID3" or head[:2] == b"\xff\xfb" or head[:2] == b"\xff\xf3")
        self.assertGreater(os.path.getsize(out), 1000)

    @unittest.skipUnless(convert.ffmpeg_available(), "ffmpeg not available")
    def test_compress_video(self):
        out = convert.compress_video(os.path.join(FIX, "clip.mp4"), self.p("c.mp4"))
        self.assertGreater(os.path.getsize(out), 1000)
        import subprocess

        probe = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=format_name",
             "-of", "csv=p=0", out],
            capture_output=True, text=True,
        )
        self.assertIn("mp4", probe.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
