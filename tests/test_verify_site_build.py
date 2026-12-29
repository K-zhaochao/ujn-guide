"""Unit tests for static-site build artifact validation."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path

from scripts.verify_site_build import REQUIRED_FILES, SITE_DIR, ZONGCE_PAGE, SiteBuildVerificationError, verify_content, verify_site


class VerifySiteBuildTests(unittest.TestCase):
    def test_recheck_same_size_and_timestamp_after_overwrite(self):
        # Windows 上同一时刻多次重写附件时，长度和 mtime 可能完全相同。
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            baseline, docs, site = root / "paths.txt", root / "docs", root / "site"
            docs.mkdir()
            site.mkdir()
            baseline.write_text("照片.webp\n", encoding="utf-8")
            prefix = bytes(256 * 1024)
            (docs / "照片.webp").write_bytes(prefix + b"abc")
            output = site / "照片.webp"
            for suffix in (b"abc", b"xyz", b"abc", b"abc0", b"ab"):
                with self.subTest(suffix=suffix):
                    output.write_bytes(prefix + suffix)
                    os.utime(output, (1700000000, 1700000000))
                    if suffix == b"abc":
                        self.assertEqual(verify_content(site, docs, baseline), (0, 1))
                    else:
                        with self.assertRaisesRegex(SiteBuildVerificationError, "与源文件不符"):
                            verify_content(site, docs, baseline)

    def test_protect_routes_and_every_binary_including_new_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            baseline, docs, site = root / "paths.txt", root / "docs", root / "site"
            baseline.write_text("index.md\n文化/社团.md\n", encoding="utf-8")
            (docs / "文化").mkdir(parents=True)
            (site / "文化/社团").mkdir(parents=True)
            (docs / "index.md").write_text("# 目录", encoding="utf-8")
            with self.assertRaisesRegex(SiteBuildVerificationError, "缺少原有内容"):
                verify_content(site, docs, baseline)
            (docs / "文化/社团.md").write_text("# 社团", encoding="utf-8")
            (site / "index.html").write_text("<div data-pagefind-body>目录</div>", encoding="utf-8")
            with self.assertRaisesRegex(SiteBuildVerificationError, "未发布正文"):
                verify_content(site, docs, baseline)
            (site / "文化/社团/index.html").write_text("<div data-pagefind-body>社团</div>", encoding="utf-8")
            (docs / "照片.webp").write_bytes(b"abc")
            (site / "照片.webp").write_bytes(b"xyz")
            os.utime(site / "照片.webp", (1700000000, 1700000000))
            with self.assertRaisesRegex(SiteBuildVerificationError, "与源文件不符"):
                verify_content(site, docs, baseline)
            (site / "照片.webp").write_bytes(b"abc")
            os.utime(site / "照片.webp", (1700000000, 1700000000))
            self.assertEqual(verify_content(site, docs, baseline), (2, 1))

    def create_valid_site(self, root: Path) -> Path:
        site_dir = root / "site"
        (site_dir / "pets").mkdir(parents=True)
        (site_dir / "pagefind").mkdir()
        (site_dir / "index.html").write_text("<!doctype html><html><head><title>济南大学校园通</title></head><body></body></html>", encoding="utf-8")
        (site_dir / "pets" / "index.html").write_text("<h1>宠物收集录</h1>", encoding="utf-8")
        (site_dir / "pagefind" / "pagefind.js").write_text("export default {}", encoding="utf-8")
        (site_dir / "pagefind" / "fragment.pf_fragment").write_bytes(b"index")
        for required in REQUIRED_FILES:
            target = site_dir / required.relative_to(SITE_DIR)
            if not target.exists():
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text("fixture", encoding="utf-8")
        (site_dir / ZONGCE_PAGE).write_text(
            '<input id="zc-gpa"><input id="zc-quality"><textarea id="zc-import-text"></textarea>'
            '<a class="md-button zc-repo-button" '
            'href="https://github.com/WHHWWHHWWHHWWHHW/zongce-calculator">原作者开源仓库</a>',
            encoding="utf-8",
        )
        return site_dir

    def test_valid_site_requires_pagefind_and_known_page(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            self.assertEqual(verify_site(self.create_valid_site(Path(directory))), 2)

    def test_missing_doctype_or_body_bom_fails(self) -> None:
        for content in ('<html><body>正文</body></html>', '<!doctype html><html><body>\ufeff正文</body></html>'):
            with self.subTest(content=content), tempfile.TemporaryDirectory() as directory:
                site = self.create_valid_site(Path(directory))
                (site / 'index.html').write_text(content, encoding='utf-8')
                with self.assertRaisesRegex(SiteBuildVerificationError, 'DOCTYPE|BOM'):
                    verify_site(site)

    def test_missing_pagefind_entry_fails(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            site_dir = self.create_valid_site(Path(directory))
            (site_dir / "pagefind" / "pagefind.js").unlink()
            with self.assertRaisesRegex(SiteBuildVerificationError, "pagefind.js"):
                verify_site(site_dir)

    def test_wrong_known_page_content_fails(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            site_dir = self.create_valid_site(Path(directory))
            (site_dir / "pets" / "index.html").write_text("<h1>错误页面</h1>", encoding="utf-8")
            with self.assertRaisesRegex(SiteBuildVerificationError, "pets/index.html"):
                verify_site(site_dir)

    def test_calculator_html_escaped_as_code_fails(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            site_dir = self.create_valid_site(Path(directory))
            (site_dir / ZONGCE_PAGE).write_text(
                '<pre>&lt;input id="zc-gpa"&gt;&lt;input id="zc-quality"&gt;'
                '&lt;textarea id="zc-import-text"&gt;&lt;/textarea&gt;</pre>', encoding="utf-8",
            )
            with self.assertRaisesRegex(SiteBuildVerificationError, "表单控件"):
                verify_site(site_dir)

    def test_missing_upstream_repository_button_fails(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            site_dir = self.create_valid_site(Path(directory))
            (site_dir / ZONGCE_PAGE).write_text(
                '<input id="zc-gpa"><input id="zc-quality"><textarea id="zc-import-text"></textarea>',
                encoding="utf-8",
            )
            with self.assertRaisesRegex(SiteBuildVerificationError, "原作者开源仓库按钮"):
                verify_site(site_dir)

    def test_missing_calculator_script_fails(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            site_dir = self.create_valid_site(Path(directory))
            (site_dir / "assets" / "zongce-calculator" / "calculator.js").unlink()
            with self.assertRaisesRegex(SiteBuildVerificationError, "calculator.js"):
                verify_site(site_dir)
