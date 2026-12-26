"""社团检索与历史汇总逐条核对，保护原来的同名条目及锚点。"""

from collections import Counter
import json
from pathlib import Path
from types import SimpleNamespace
import unittest

from selectolax.lexbor import LexborHTMLParser

from hooks.clubs import ARCHIVE, directory, on_page_content

ROOT = Path(__file__).resolve().parents[1]


def build(content):
    page = SimpleNamespace(file=SimpleNamespace(src_uri=ARCHIVE + ".md"))
    return LexborHTMLParser(on_page_content(content, page=page)).body


class ClubsTests(unittest.TestCase):
    def test_archive_and_index_cover_all_names_categories_and_campuses(self):
        site = ROOT / "site"
        if not (site / "index.html").exists():
            self.skipTest("先构建校园通")
        rows = json.loads((site / "clubs/finder.json").read_text(encoding="utf-8"))
        page = LexborHTMLParser((site / ARCHIVE / "index.html").read_bytes()).css_first(".ujn-page")
        self.assertEqual(directory(page), rows)
        names = {row["name"]: row for row in rows}
        self.assertGreaterEqual(len(names), 166)
        self.assertEqual(len(names), len(rows))
        by_name = Counter()
        for row in rows:
            self.assertRegex(row["id"], "^club-[a-f0-9]{12}$")
            for entry in row["entries"]:
                self.assertRegex(entry["anchor"], "^entry-[a-f0-9]{12}$")
                target = page.css_first('li[id="' + entry["anchor"] + '"]')
                self.assertEqual(row["name"], target.text(strip=True))
                by_name[row["name"]] += 1
        original = (ROOT / "docs" / (ARCHIVE + ".md")).read_text(encoding="utf-8")
        self.assertEqual(by_name, Counter(line.split(". ", 1)[1] for line in original.splitlines()
                                         if line and line[0].isdigit()))
        self.assertEqual({item["campus"] for item in names["济南大学耕耘创业者协会"]["entries"]},
                         {"中心校区", "舜耕校区"})
        self.assertEqual({item["group"] for item in names["济南大学图书馆志愿者协会"]["entries"]},
                         {"兴趣爱好类", "校级学生组织"})

    def test_row_anchors_do_not_depend_on_order(self):
        header = "<h3>（一）兴趣爱好类</h3><h4>中心校区</h4>"
        name = "<li>济南大学青笋剧团</li>"
        a = directory(build(header + "<ol>" + name + "</ol>"))
        b = directory(build(header + '<ol><li id="prior">济南大学甲协会</li>' + name + "</ol>"))
        self.assertEqual(a[0], b[1])
        self.assertEqual(b[0]["entries"][0]["anchor"], "prior")

    def test_ambiguous_archive_never_silently_reassigns_entries(self):
        row = "<li>济南大学测试协会</li>"
        with self.assertRaisesRegex(ValueError, "校区"):
            directory(build("<h3>（一）兴趣爱好类</h3><ol>" + row + "</ol>"))
        with self.assertRaisesRegex(ValueError, "重复"):
            directory(build("<h3>（一）兴趣爱好类</h3><h4>中心校区</h4><ol>" + row * 2 + "</ol>"))
