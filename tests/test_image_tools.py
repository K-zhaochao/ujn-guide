"""图片维护命令的只读模式、原图保护与截图度量。"""

from contextlib import redirect_stdout, redirect_stderr
from io import StringIO
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts.images import build_thumbs, optimize_assets


ROOT = Path(__file__).resolve().parents[1]


class ImageToolsTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name).resolve()
        self.docs = root / "docs"
        self.assets = self.docs / "assets"
        self.assets.mkdir(parents=True)
        self.source = self.assets / "校徽.webp"
        shutil.copyfile(ROOT / "docs/assets/ujn-logo.webp", self.source)
        self.patch = patch.multiple(optimize_assets, PROJECT_ROOT=root, DOCS_DIR=self.docs, ASSETS_DIR=self.assets)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def test_thumbnail_conversion_retains_original_and_can_replace_only_thumbnail(self):
        expected = self.source.read_bytes()
        thumb = build_thumbs.thumb_path(self.source, self.assets / "thumbs")
        for width in (60, 48):
            size, actual_width = build_thumbs.build_thumb(self.source, thumb, width, 78)
            self.assertEqual(actual_width, width)
            self.assertEqual(size, thumb.stat().st_size)
            self.assertLess(size, len(expected))
            self.assertEqual(self.source.read_bytes(), expected)
        self.assertTrue(build_thumbs.is_fresh(self.source, thumb))

    def test_check_is_read_only_even_if_conflicting_arguments_are_supplied(self):
        placeholder = self.assets / "测试.png"
        placeholder.write_bytes(b"X" * 1024)
        args = ["optimize_assets.py", "--check", "--min-kb", "1", str(placeholder)]
        with patch.object(sys, "argv", args), redirect_stdout(StringIO()):
            optimize_assets.main()
        with patch.object(sys, "argv", args + ["--apply"]), redirect_stderr(StringIO()):
            with self.assertRaises(SystemExit) as result:
                optimize_assets.main()
            self.assertEqual(result.exception.code, 2)
        self.assertEqual(placeholder.read_bytes(), b"X" * 1024)
        self.assertFalse(placeholder.with_suffix(".webp").exists())

    def test_only_matching_local_image_links_change(self):
        source = self.assets / "东门.png"
        page = self.docs / "index.md"
        page.write_text('![图](assets/东门.png?v=1#map) [外部](https://example.org/东门.png) '
                        '<img src="/assets/%E4%B8%9C%E9%97%A8.png"> 东门.png', encoding="utf-8")
        changed = optimize_assets.rewrite_references(source, source.with_suffix(".webp"))
        self.assertEqual(changed, [page])
        self.assertEqual(page.read_text(encoding="utf-8"),
                         '![图](assets/东门.webp?v=1#map) [外部](https://example.org/东门.png) '
                         '<img src="/assets/%E4%B8%9C%E9%97%A8.webp"> 东门.png')

    def test_compare_detects_dimensions_and_identical_images(self):
        target = self.assets / "thumb.webp"
        build_thumbs.build_thumb(self.source, target, 48, 75)
        tool = ROOT / "scripts/verify/diff-pixels.mjs"
        a, b, changed = json.loads(subprocess.check_output(["node", tool, target, target]))
        self.assertEqual(a, b)
        self.assertEqual(changed, 0)
        a, b, _ = json.loads(subprocess.check_output(["node", tool, self.source, target]))
        self.assertNotEqual(a, b)
