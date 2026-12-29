"""保护统计范围、指南更新日期、原文以及未开通时的静态输出。"""

import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from selectolax.lexbor import LexborHTMLParser

from hooks import readership


ROOT = Path(__file__).resolve().parents[1]


class ReadingBuildTests(unittest.TestCase):
    def test_revisions_ignore_shallow_clones_and_keep_latest_commit(self):
        output = ":2026-12-28\0\ndocs/目录/测试.md\0docs/icon.svg\0:2026-12-01\0\ndocs/目录/测试.md\0docs/rules/a.md\0"
        with patch.object(readership.subprocess, "check_output", side_effect=["false\n", output]):
            self.assertEqual(readership.revisions(), {"目录/测试.md": "2026-12-28", "rules/a.md": "2026-12-01"})
        with patch.object(readership.subprocess, "check_output", return_value="true\n"):
            self.assertEqual(readership.revisions(), {})
        with patch.object(readership.subprocess, "check_output", side_effect=OSError):
            self.assertEqual(readership.revisions(), {})

    def test_public_guides_preserve_body_and_use_stable_ids_even_if_title_changes(self):
        src = "green-book/academic/score-rules.md"
        state = {"dates": {src: "2026-12-26"}, "endpoint": "", "pages": {}}
        config = SimpleNamespace(extra={"readership": state})
        article = '<details class="ujn-mobile-toc"><summary>目录</summary></details><p>原文 &amp; 公式</p>'
        page = SimpleNamespace(file=SimpleNamespace(src_uri=src), url="green-book/academic/score-rules/")
        def render(title):
            page.content = f'<h1 id="a">{title}<a class="headerlink">#</a></h1>' + article
            return readership.on_page_context({}, page=page, config=config)["reading_id"]
        first = render("📊 成绩规则")
        self.assertEqual(state["pages"][first]["title"], "成绩规则")
        self.assertIn('datetime="2026-12-26"', page.content)
        self.assertTrue(page.content.endswith(article))
        state["dates"].clear()
        self.assertEqual(first, render("更名指南"))
        self.assertNotIn("ujn-reading-meta", page.content)
        self.assertTrue(page.content.endswith(article))

    def test_reject_url_with_path_query_or_credentials(self):
        for url in ("http://unsafe.example", "https://example.org/api", "https://name@host.test", "https://host.test?q=1"):
            with self.subTest(url=url), patch.dict("os.environ", UJN_READERSHIP_URL=url):
                with self.assertRaises(ValueError):
                    readership.on_config(SimpleNamespace(extra={}))

    def test_sensitive_pages_have_no_article_id(self):
        for path in ("green-book/scholarship/zongce-calculator.md", "site-guide/map.md",
                     "tools/timetable.md", "phone-book/colleges.md", "tools/targets.md",
                     "tools/offline.md", "tools/backup.md", "pets/cats/1.md", "contribute/index.md"):
            self.assertIsNone(readership.article_kind(path))

    def test_published_index_matches_the_actual_guides_and_campus_map(self):
        root = ROOT / "site"
        if not (root / "index.html").is_file():
            self.skipTest("请先构建站点")
        records = json.loads((root / "readership.json").read_text(encoding="utf-8"))
        places = {item["path"] for item in records.values() if item["kind"] == "place"}
        finder = json.loads((root / "site-guide/finder.json").read_text(encoding="utf-8"))
        self.assertEqual(places, {"site-guide/" + item["url"] for item in finder if item.get("points")})
        self.assertNotIn("site-guide/main-campus/campus-card-guide/", places)
        self.assertIn("green-book/academic/score-rules/", {r["path"] for r in records.values()})
        self.assertEqual(len(records), len({r["path"] for r in records.values()}))
        for key, item in records.items():
            self.assertRegex(key, r"^[0-9a-f]{20}$")
            self.assertTrue(item["title"].strip())
            self.assertRegex(item["path"], r"^(site-guide|green-book|rules|clubs|campus-life)/")
        for path in ("", "site-guide/", "green-book/academic/score-rules/", "tools/timetable/"):
            doc = LexborHTMLParser((root / path / "index.html").read_text(encoding="utf-8"))
            self.assertNotIn("um.matehub.top", doc.html)
            if not doc.css_first('meta[name="ujn-readership"]') or path.startswith("tools/"):
                self.assertIsNone(doc.css_first("[data-readership]"))
            else:
                self.assertIsNotNone(doc.css_first("[data-readership]"))
