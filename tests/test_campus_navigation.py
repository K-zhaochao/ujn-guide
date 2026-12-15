"""Check generated campus navigation against the static content that remains without JS."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

from selectolax.lexbor import LexborHTMLParser

from hooks import finder, home, navigation

ROOT = Path(__file__).resolve().parents[1]


class FinderTests(unittest.TestCase):
    def test_contacts_preserve_groups_line_breaks_and_notes(self):
        page = LexborHTMLParser("""
            <h2 id="_8">十六、文学院</h2>
            <details><summary>展开</summary><table><tbody><tr>
            <td>教学、科研</td><td>0531-12345678（西）<br>0531-87654321（东）</td>
            </tr></tbody></table></details>""")
        self.assertEqual(finder.contacts(page, "colleges/"), [{
            "name": "文学院", "url": "colleges/#_8",
            "rows": [["教学、科研", ["0531-12345678（西）", "0531-87654321（东）"]]],
        }])

    def test_missing_table_or_out_of_directory_link_fails_build(self):
        page = LexborHTMLParser("<table><tr><td>未归组的办公室</td></tr></table>")
        with self.assertRaises(ValueError):
            finder.contacts(page, "colleges/")
        for url in ["../", "/root/", "../../other/", "https://example.com/"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                finder.article(ROOT, url)

    def test_places_use_actual_anchors_and_ignore_non_locations(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "campus/halls").mkdir(parents=True)
            (root / "campus/index.html").write_text(
                '<div class="ujn-page"><h1>🏫 测试校区</h1><div class="ujn-place-list">'
                '<a href="halls/"><strong>报告厅</strong><small>讲座场地</small></a></div></div>',
                encoding="utf-8")
            (root / "campus/halls/index.html").write_text(
                '<div class="ujn-page"><h2 id="gallery" data-finder-ignore>内部地图</h2>'
                '<h2 id="great-hall">大礼堂</h2></div>', encoding="utf-8")
            self.assertEqual(finder.places(root, "campus/"), [{
                "campus": "测试校区", "url": "campus/halls/", "name": "报告厅",
                "note": "讲座场地", "sections": [["大礼堂", "great-hall"]],
            }])

    def test_real_indexes_cover_static_links_and_every_contact(self):
        site = ROOT / "site"
        if not (site / "index.html").exists():
            self.skipTest("还没有构建产物")
        for name in ["site-guide", "phone-book"]:
            folder = site / name
            entries = json.loads((folder / "finder.json").read_text(encoding="utf-8"))
            self.assertTrue(entries)
            hub = LexborHTMLParser((folder / "index.html").read_text(encoding="utf-8"))
            self.assertTrue(hub.css_first("[data-ujn-finder][hidden]"))
            links = [a.attrs["href"] for a in hub.css("[data-finder-browse] a[href]")]
            self.assertTrue(links)
            if name == "site-guide":
                targets = {campus + a.attrs["href"] for campus in links
                           for a in finder.article(folder, campus).css(".ujn-place-list a[href]")}
                self.assertEqual(targets, {row["url"] for row in entries})
                for row in entries:
                    page = finder.article(folder, row["url"])
                    for label, anchor in row["sections"]:
                        self.assertEqual(page.css_first(f'h2[id="{anchor}"]').text(strip=True), label)
            else:
                tables = {path: finder.article(folder, path) for path in links}
                count = sum(len(page.css("tbody tr")) for page in tables.values())
                self.assertEqual(count, sum(len(row["rows"]) for row in entries))
                for row in entries:
                    path, anchor = row["url"].split("#")
                    self.assertIn(row["name"], tables[path].css_first(f'h2[id="{anchor}"]').text(strip=True))


class NavigationTests(unittest.TestCase):
    def test_only_leading_standalone_return_link_is_moved(self):
        page = SimpleNamespace(url="site-guide/main-campus/library-guide/", meta={})
        after = '<p>请<a href="../">返回</a>查看地图。</p>'
        source = '<p><img alt="←"><a href="../library/">返回图书馆</a></p><hr><h1>指南</h1>' + after
        output = navigation.on_page_content(source, page=page)
        self.assertEqual(page.meta["ujn_parent"], ("图书馆", "site-guide/main-campus/library/"))
        self.assertNotIn("<hr>", output)
        self.assertIn(after, output)
        self.assertEqual(navigation.on_page_content(after, page=page), after)
        self.assertNotIn("ujn_parent", page.meta)

    def test_home_uses_same_week_configuration_as_the_calendar(self):
        page = SimpleNamespace(file=SimpleNamespace(src_uri="index.md"))
        def get(path):
            if path == "school-calendar/index.md":
                return SimpleNamespace(content_string=(ROOT / "docs" / path).read_text(encoding="utf-8"))
            return None
        files = SimpleNamespace(get_file_from_path=get)
        source = (ROOT / "docs/index.md").read_text(encoding="utf-8")
        term = LexborHTMLParser(get("school-calendar/index.md").content_string).css_first("[data-term-start]")
        for marker in ("data-ujn-today", 'data-ujn-today=""'):
            with self.subTest(marker=marker):
                html = source.replace("data-ujn-today", marker)
                markup = home.on_page_content(html, page=page, files=files)
                today = LexborHTMLParser(markup).css_first("[data-ujn-today]")
                keys = {"data-term-start", "data-term-weeks", "data-term-exams"}
                old = LexborHTMLParser(html).css_first("[data-ujn-today]")
                self.assertEqual(set(today.attributes), set(old.attributes) | keys)
                for key in keys:
                    self.assertEqual(today.attrs[key], term.attrs[key])

    def test_invalid_calendar_configuration_fails_build(self):
        page = SimpleNamespace(file=SimpleNamespace(src_uri="index.md"))
        for start, exams in [("2026-09-08", 19), ("2026-09-07", 21)]:
            data = f'<div data-term-start="{start}" data-term-weeks="20" data-term-exams="{exams}"></div>'
            files = SimpleNamespace(get_file_from_path=lambda path: SimpleNamespace(content_string=data))
            with self.assertRaises(ValueError):
                home.on_page_content(home.MARKER, page=page, files=files)
