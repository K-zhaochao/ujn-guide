"""Check generated campus navigation against the static content that remains without JS."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from urllib.parse import urljoin
from xml.etree import ElementTree

from selectolax.lexbor import LexborHTMLParser

from hooks import finder, home, navigation

ROOT = Path(__file__).resolve().parents[1]


class FinderTests(unittest.TestCase):
    def test_library_room_index_preserves_classification_and_rejects_bad_anchors(self):
        path = ROOT / "docs/site-guide/main-campus/library-shelves.md"
        source = path.read_text(encoding="utf-8")
        rooms = finder.shelves(LexborHTMLParser(source))
        self.assertEqual(len(rooms), 16)
        self.assertEqual(sum(bool(item["codes"]) for item in rooms), 11)
        per_code = {code: r["number"] for r in rooms for code in r["codes"]}
        self.assertEqual([per_code[c] for c in ["TP", "I1", "I2", "F", "O"]], ["501", "507", "607", "407", "701"])
        for old, new in [('id="shelf-501"', 'id="shelf-500"'), ('data-codes="TP"', 'data-codes="F"'),
                         ('5 楼东 · 501', '6 楼东 · 501')]:
            with self.assertRaisesRegex(ValueError, "阅览室|馆藏"):
                finder.shelves(LexborHTMLParser(source.replace(old, new)))
        index = ROOT / "site/site-guide/main-campus/library-shelves/rooms.json"
        if (ROOT / "site/index.html").exists():
            self.assertEqual(json.loads(index.read_text(encoding="utf-8")), rooms)

    def test_office_links_survive_number_and_order_changes_without_guessing_duplicate_names(self):
        page = SimpleNamespace(file=SimpleNamespace(src_uri="phone-book/colleges.md"), present_anchor_ids=set())

        def anchors(offices):
            page.present_anchor_ids.clear()
            table = "".join(f"<tr><td>{name}</td><td>{num}</td></tr>" for name, num in offices)
            html = f'<h2 id="_2">一、学院</h2><details><table>{table}</table></details>'
            result = finder.on_page_content(html, page=page)
            identifiers = [row.attrs.get("id") for row in LexborHTMLParser(result).css("tr")]
            self.assertEqual(page.present_anchor_ids, set(identifiers) - {None})
            return identifiers

        first, second = anchors([("教学管理办公室", "0000"), ("学生工作办公室", "0001")])
        self.assertRegex(first, "^office-[0-9a-f]{12}$")
        self.assertNotEqual(first, second)
        self.assertEqual([second, first], anchors([("学生工作办公室", "0002"), ("教学管理办公室", "0003")]))
        self.assertEqual([None, None], anchors([("副院长室", "0001"), ("副院长室", "0002")]))

    def test_map_ids_coordinates_and_links_are_validated(self):
        point = ["hall", "礼堂", 5, 8, "halls", "北礼堂"]

        def attach(*points):
            pages = [{"url": "main-campus/halls/", "sections": [["北礼堂", "north"]]}]
            finder.add_map_points(pages, {
                "main": {"width": 10, "height": 40, "points": {"生活": points}},
            })
            return pages[0]["points"]

        self.assertEqual(attach(point), [{
            "id": "main-hall", "name": "礼堂", "group": "生活",
            "x": .5, "y": .2, "section": "north",
        }])
        self.assertNotIn("section", attach(point[:-1])[0])
        with self.assertRaises(ValueError):
            attach(point, point)
        for pos, value in [(0, "../"), (0, ""), (1, " "), (2, 0), (2, 11), (3, 40),
                           (4, "removed"), (5, "改名后的地点")]:
            with self.subTest(pos=pos, value=value), self.assertRaises(ValueError):
                attach([*point[:pos], value, *point[pos + 1:]])

    def test_map_coordinates_use_the_actual_campus_artwork(self):
        maps = json.loads((ROOT / "hooks/campus-points.json").read_text(encoding="utf-8"))
        self.assertEqual(set(maps), {"main", "shungeng"})
        for campus, data in maps.items():
            drawing = ElementTree.parse(ROOT / f"docs/assets/images/map-{campus}.svg").getroot()
            self.assertEqual(drawing.get("viewBox"), f"0 0 {data['width']} {data['height']}")
            self.assertEqual(drawing.get("id"), "night")
            style = drawing.findtext("{http://www.w3.org/2000/svg}style", "")
            self.assertIn(":root:target", style)
            for layer in ("campus", "academic", "housing", "road", "water", "path"):
                self.assertIn(f"--{layer}:", style)
                self.assertTrue(any(f"var(--{layer}," in attr for node in drawing.iter()
                                    for attr in node.attrib.values()))
            self.assertEqual(set(data["points"]), {"教学", "生活", "公寓", "运动", "餐饮"})
            self.assertTrue(all(data["points"].values()))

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
                navigation.on_post_page('<div class="ujn-page"><h1>🏫 测试校区</h1><div class="ujn-place-list">'
                                        '<a href="halls/"><strong>报告厅</strong><small>讲座场地</small></a></div></div>'),
                encoding="utf-8")
            (root / "campus/halls/index.html").write_text(
                '<div class="ujn-page"><h2 id="gallery" data-finder-ignore>内部地图</h2>'
                '<h2 id="great-hall">大礼堂</h2></div>', encoding="utf-8")
            self.assertEqual(finder.places(root, "campus/"), [{
                "campus": "测试校区", "url": "campus/halls/", "name": "报告厅",
                "note": "讲座场地", "sections": [["大礼堂", "great-hall"]],
            }])

    def test_covers_choose_local_previews_in_the_correct_section(self):
        one, two = "1" * 32, "a" * 32
        base = "../../../assets/place-previews/"
        page = LexborHTMLParser(f"""
            <a class="glightbox"><img src="{base}{one}.webp"></a>
            <a class="glightbox"><img src="{base}{two}.webp" data-finder-cover></a>
            <h2 id="west">西门</h2><img src="{base}{two}.webp">
            <a class="glightbox"><img src="https://example.org/assets/place-previews/{one}.webp"></a>
            <a class="glightbox"><img src="{base}not-a-hash.webp"></a>
            <h2 id="east">东门</h2>
            <a class="glightbox"><img src="{base}{one}.webp"></a>
            <a class="glightbox"><img src="{base}{two}.webp"></a>
            <h2 id="floor" data-finder-ignore>平面图</h2>
            <a class="glightbox"><img src="{base}{two}.webp"></a>""")
        self.assertEqual(finder.covers(page, "main-campus/gates/", {"west", "east"}), {"": two, "east": one})

    def test_all_campuses_render_once_with_real_anchors_and_optional_photos(self):
        rows = [
            {"campus": "主校区", "url": "main-campus/gates/", "photos": {"east": "east-thumb"},
             "points": [{"name": "东门 <北苑>", "section": "east", "group": "生活", "id": "main-east"},
                        {"name": "西门", "section": "west", "group": "生活", "id": "main-west", "x": .26, "y": .62}]},
            {"campus": "舜耕校区", "url": "shungeng-campus/hospital/",
             "points": [{"name": "校医院", "group": "生活", "id": "shungeng-hospital", "x": .47, "y": .31}]},
        ]
        with TemporaryDirectory() as folder:
            root = Path(folder)
            path = root / "index.html"
            path.write_text('<div data-place-directory data-pagefind-ignore></div><div>原文</div>', encoding="utf-8")
            finder.write_place_directory(root, rows)
            html = path.read_text(encoding="utf-8")
            finder.write_place_directory(root, rows)
            self.assertEqual(path.read_text(encoding="utf-8"), html)
            self.assertTrue(html.endswith("<div>原文</div>"))
            cards = LexborHTMLParser(html).css("[data-place-directory] li")
            self.assertEqual([node.css_first("small").text() for node in cards], ["主校区", "舜耕校区", "主校区"])
            self.assertEqual(cards[0].css_first("strong").text(), "东门 <北苑>")
            self.assertEqual(cards[0].css_first("img").attrs["src"], "../assets/place-thumbs/east-thumb.webp")
            self.assertEqual(cards[1].css_first(".place-inset img").attrs["src"], "../assets/images/map-shungeng.svg")
            self.assertEqual(cards[2].css_first(".place-inset img").attrs["style"], "transform:translate(-26.000%,-62.000%)")
            self.assertEqual(cards[2].css_first("a").attrs["href"], "main-campus/gates/#west")
            self.assertEqual(cards[2].css_first(".place-locate").attrs["href"], "map/#main-west")
            for invalid in ("<p>原文</p>", html + html):
                path.write_text(invalid, encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "唯一"):
                    finder.write_place_directory(root, rows)
                self.assertEqual(path.read_text(encoding="utf-8"), invalid)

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
                points = set()
                illustrated = set()
                for row in entries:
                    page = finder.article(folder, row["url"])
                    self.assertEqual(row.get("photos", {}), finder.covers(
                        page, row["url"], {anchor for _, anchor in row["sections"]}))
                    for photo in row.get("photos", {}).values():
                        self.assertTrue((site / "assets/place-thumbs" / (photo + ".webp")).is_file())
                    for label, anchor in row["sections"]:
                        self.assertEqual(page.css_first(f'h2[id="{anchor}"]').text(strip=True), label)
                    for point in row.get("points", []):
                        self.assertNotIn(point["id"], points)
                        points.add(point["id"])
                        if point.get("section", "") in row.get("photos", {}):
                            illustrated.add(point["id"])
                        self.assertTrue(point["id"].startswith(row["url"].split("-campus/")[0] + "-"))
                        if "section" in point:
                            self.assertIn(point["section"], [anchor for _, anchor in row["sections"]])
                maps = json.loads((ROOT / "hooks/campus-points.json").read_text(encoding="utf-8"))
                self.assertEqual(points, {
                    campus + "-" + point[0] for campus, data in maps.items()
                    for group in data["points"].values() for point in group
                })
                self.assertTrue({"main-t10", "main-library", "shungeng-library", "shungeng-arts"} <= points)
                self.assertGreaterEqual(len(illustrated), 98)
                self.assertTrue({"main-t10", "main-library", "shungeng-library"} <= illustrated)
                cards = hub.css("[data-place-directory] li")
                self.assertEqual(len(cards), len(points))
                self.assertEqual({c.css_first("small").text() for c in cards[:2]}, {"主校区", "舜耕校区"})
                actual = {card.css_first(".place-locate").attrs["href"]:
                          (card.css_first(".place-open").attrs["href"], card.css_first("strong").text(),
                           card.css_first("small").text()) for card in cards}
                expected = {"map/#" + point["id"]: (row["url"] + ("#" + point["section"] if "section" in point else ""),
                            point["name"], row["campus"]) for row in entries for point in row.get("points", [])}
                self.assertEqual(actual, expected)
                self.assertEqual(len(hub.css('[data-place-directory] img[loading="lazy"]')), len(points))
                self.assertEqual(len(hub.css('[data-place-directory] .place-inset')), len(points - illustrated))
            else:
                tables = {path: finder.article(folder, path) for path in links}
                count = sum(len(page.css("tbody tr")) for page in tables.values())
                self.assertEqual(count, sum(len(row["rows"]) for row in entries))
                for row in entries:
                    path, anchor = row["url"].split("#")
                    self.assertIn(row["name"], tables[path].css_first(f'h2[id="{anchor}"]').text(strip=True))
                    for office, _, *link in row["rows"]:
                        if link:
                            self.assertEqual(tables[path].css_first(f'tr[id="{link[0]}"] td').text(strip=True), office)


class NavigationTests(unittest.TestCase):
    def test_desktop_navigation_only_lists_peers_and_keeps_full_menu(self):
        site = ROOT / "site"
        if not (site / "index.html").exists():
            self.skipTest("还没有构建产物")

        def sidebar(path):
            page = LexborHTMLParser((site / path / "index.html").read_text(encoding="utf-8"))
            targets = {urljoin("/" + path + "/", link.attrs["href"]) for link in page.css(".md-nav--primary a[href]")}
            self.assertIn("/site-guide/shungeng-campus/library/", targets)
            return page.css_first(".ujn-related")

        for hub in ("site-guide", "green-book", "phone-book", "rules", "tools/timetable"):
            self.assertIsNone(sidebar(hub), hub)
        for path, heading, current in (
            ("site-guide/main-campus/teaching-2", "主校区 · 教学楼", "第2教学楼"),
            ("site-guide/shungeng-campus/canteen", "舜耕校区", "食堂"),
            ("green-book/academic/score-rules", "学业管理", "成绩规则"),
        ):
            nav = sidebar(path)
            self.assertEqual(nav.css_first("strong").text(), heading)
            self.assertEqual([link.text() for link in nav.css('a[aria-current="page"]')], [current])
            self.assertEqual(len(nav.css("a")), len({link.attrs["href"] for link in nav.css("a")}))
            self.assertFalse(nav.css("ul ul"))
            self.assertFalse(nav.css('a[href*="curriculum/college-"]'))
        self.assertIn("信息楼", sidebar("site-guide/main-campus/teaching-2").css_first("a").attrs["aria-label"])

    def test_pet_album_keeps_photos_links_order_and_interleaved_text(self):
        photo = '<p><a class="glightbox" href="{0}"><img alt="小米花" src="{0}"></a></p>'
        html = photo.format('a') + '\n' + photo.format('b') + '<p>拍摄说明</p>' + photo.format('c')
        page = SimpleNamespace(file=SimpleNamespace(src_uri='pets/cats/小米花.md'))
        parsed = LexborHTMLParser(navigation.on_post_page(html, page=page))
        self.assertEqual([x.attrs['href'] for x in parsed.css('.pet-photos a')], ['a', 'b', 'c'])
        self.assertEqual([img.attrs.get('loading') for img in parsed.css('img')], [None, 'lazy', None])
        self.assertEqual(parsed.css_first('.pet-photos + p').text(), '拍摄说明')
        page.file.src_uri = 'pets/index.md'
        self.assertEqual(navigation.on_post_page(html, page=page), html)

    def test_shortcuts_render_without_script_or_gradient_dependencies(self):
        current = ROOT / "docs/assets/images/services.svg"
        icons = ElementTree.parse(current).getroot()
        names = {symbol.attrib["id"] for symbol in icons}
        self.assertEqual(len(names), 27)
        self.assertTrue(all(symbol.attrib["viewBox"] == "0 0 24 24" for symbol in icons))
        self.assertNotIn("url(", current.read_text(encoding="utf-8"))
        page = LexborHTMLParser((ROOT / "docs/index.md").read_text(encoding="utf-8"))
        links = page.css(".ujn-home-quick [data-quick]")
        self.assertEqual(len(links), 8)
        for link in links:
            key = link.attrs["data-quick"]
            self.assertIn(key, names)
            self.assertIn('href="assets/images/services.svg#' + key + '"', link.html)
        # 旧网址仍可由书签和老页面访问。
        self.assertTrue((ROOT / "docs/assets/images/shortcuts.svg").is_file())

    def test_arrow_is_available_offline_even_for_nested_policies(self):
        page = SimpleNamespace(url="green-book/scholarship/appendix/规定/", meta={})
        external = "https://cdn.jsdelivr.net/gh/jdecked/twemoji@16.0.1/assets/svg/2b05.svg"
        source = f'<p><img alt="⬅" src="{external}" title=":arrow_left:"><a href="../../">评选须知</a></p>'
        result = navigation.on_page_content(source, page=page)
        self.assertEqual(result, source.replace(external, "../../../../assets/images/back-to-list.svg"))
        self.assertTrue((ROOT / "docs/assets/images/back-to-list.svg").is_file())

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
                self.assertEqual(set(today.attributes), set(old.attributes) | keys | {"data-terms"})
                self.assertEqual(len(json.loads(today.attrs["data-terms"])), 3)
                for key in keys:
                    self.assertEqual(today.attrs[key], term.attrs[key])
        page.file.src_uri = "tools/timetable.md"
        planner = (ROOT / "docs/tools/timetable.md").read_text(encoding="utf-8")
        result = home.on_page_content(planner, page=page, files=files)
        target = LexborHTMLParser(result).css_first("[data-ujn-timetable]")
        for key in keys:
            self.assertEqual(target.attrs[key], term.attrs[key])
        self.assertEqual(target.attrs["data-terms"], today.attrs["data-terms"])
        periods = json.loads(target.attrs["data-periods"])
        self.assertEqual(len(periods), 11)
        self.assertEqual(periods[0], ["08:00", "08:50"])
        self.assertEqual(periods[-1], ["20:55", "21:45"])
        page.file.src_uri = "tools/study.md"
        study = (ROOT / "docs/tools/study.md").read_text(encoding="utf-8")
        result = home.on_page_content(study, page=page, files=files)
        target = LexborHTMLParser(result).css_first("[data-ujn-study]")
        self.assertEqual(target.attrs["data-terms"], today.attrs["data-terms"])
        self.assertNotIn("data-term-start", target.attributes)
        self.assertNotIn("data-periods", target.attributes)

    def test_calendar_rejects_overlap_partial_week_errors_and_out_of_order_periods(self):
        fall = '<div data-term-start="2026-09-07" data-term-weeks="20" data-term-exams="19"></div>'
        summer = '<div data-term-start="2027-07-05" data-term-end="2027-07-23" data-term-weeks="3" data-term-exams="0"></div>'
        periods = '<p data-class-period>第 1 节<time>08:00</time><time>08:50</time></p>'
        terms, slots = home.read_calendar(fall + summer + periods)
        self.assertEqual(terms[-1]["until"], "2027-07-23")
        self.assertEqual(slots, [["08:00", "08:50"]])
        for bad in [fall + fall, summer + fall, summer.replace("07-23", "07-26"), periods + periods,
                    periods.replace("08:50", "07:55"), periods + periods.replace("第 1", "第 2")]:
            with self.assertRaises(ValueError):
                home.read_calendar(bad)

    def test_calendar_export_needs_unique_named_dates_within_term(self):
        mark = ('<time datetime="2026-09-05" data-through="2026-09-06" data-audience="returning" '
                'data-milestone="return" data-label="报到注册">9 月 5、6 日</time>')
        term = ('<div data-term-start="2026-09-07" data-term-weeks="20" data-term-exams="19">'
                '<div data-term-summary>{}</div></div>')
        self.assertEqual(home.read_calendar(term.format(mark))[0][0]["weeks"], 20)
        for invalid in ["", mark * 2, mark.replace("returning", "new"), mark.replace("09-06", "09-04"),
                        mark.replace("2026-09-06", "2027-01-25"), mark.replace("2026-09-05", "20260905"),
                        mark.replace('"return"', '"week-1"'), mark.replace('"return"', '"exams"'),
                        mark.replace("报到注册", " "), mark.replace("09-05", "02-29")]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                home.read_calendar(term.format(invalid))
        with self.assertRaises(ValueError):
            home.read_calendar(term.format(mark) + "<div data-term-summary></div>")

    def test_invalid_calendar_configuration_fails_build(self):
        page = SimpleNamespace(file=SimpleNamespace(src_uri="index.md"))
        for start, exams in [("2026-09-08", 19), ("2026-09-07", 21)]:
            data = f'<div data-term-start="{start}" data-term-weeks="20" data-term-exams="{exams}"></div>'
            files = SimpleNamespace(get_file_from_path=lambda path: SimpleNamespace(content_string=data))
            with self.assertRaises(ValueError):
                home.on_page_content(home.MARKER, page=page, files=files)


class MobileContentsTests(unittest.TestCase):
    article = ('<h1>地点通</h1><h2 id="first">第一节<a class="headerlink" href="#first">¶</a></h2>'
               '<h3 id="子标题">位置 &amp; 交通</h3><h2>无锚点</h2><h4 id="x">四级</h4>'
               '<h2 id="last">&lt;最后&gt;</h2>')

    def render(self, src="site-guide/main-campus/index.md", html=None, **meta):
        page = SimpleNamespace(file=SimpleNamespace(src_uri=src), meta=meta,
                               content=self.article if html is None else html)
        for _ in range(2):
            navigation.on_page_context({}, page=page)
        return page.content

    def test_real_sections_after_title_without_permalinks_or_search_noise(self):
        content = self.render()
        tree = LexborHTMLParser(content)
        self.assertEqual(len(tree.css(".ujn-mobile-toc")), 1)
        menu = tree.css_first("h1 + details.ujn-mobile-toc[data-pagefind-ignore]")
        self.assertNotIn("open", menu.attrs)
        self.assertEqual(menu.css_first("summary").text(), "本页目录 · 3 节")
        self.assertEqual([a.attrs["href"] for a in menu.css("a")], ["#first", "#子标题", "#last"])
        self.assertEqual([a.text() for a in menu.css("a")], ["第一节", "位置 & 交通", "<最后>"])
        self.assertEqual(menu.css_first("li.ujn-mobile-toc__sub").text(), "位置 & 交通")
        self.assertIn(self.article.split("</h1>")[1], content)

    def test_decorations_do_not_change_content_or_fragment_ids(self):
        intro = '<h2 id="one">📚 图书馆</h2><h3>⚠️ 避险提醒</h3><p>📚 原文</p>'
        text = '<a href="#one">📚 正文链接</a><code>📚 示例</code>'
        result = navigation.on_post_page(intro + text)
        self.assertIn('<h2 id="one"><span class="ujn-ornament" aria-hidden="true">📚</span> 图书馆</h2>', result)
        self.assertIn('<h3>⚠️ 避险提醒</h3><p>📚 原文</p>' + text, result)

    def test_export_dialog_is_not_a_chapter(self):
        dialog = '<dialog><h2 id="export-title">导出校历</h2></dialog>'
        article = '<h1>校历</h1><h2 id="classes">上课时间</h2>' + dialog
        self.assertEqual(self.render(html=article), article)
        extended = self.render(html=article + '<h2 id="break">寒假</h2>')
        self.assertIn(dialog, extended)
        self.assertNotIn('href="#export-title"', extended)

    def test_no_clutter_on_interactive_or_short_pages(self):
        for src in ["tools/index.md", "tools/timetable.md", "index.md", "pets/index.md",
                    "green-book/scholarship/zongce-calculator.md"]:
            self.assertNotIn("ujn-mobile-toc", self.render(src))
        for html in ["", "<h1>第一篇</h1><h2 id='one'>一节</h2>", self.article[12:],
                     self.article + '<div data-room-plan></div>',
                     self.article + '<div class="ujn-card-links"></div>',
                     self.article + '<div data-arrival-progress></div>']:
            self.assertEqual(self.render(html=html), html)
        self.assertEqual(self.render(hide=["toc"]), self.article)

    def test_hidden_toc_cannot_override_dynamic_fragments(self):
        page = SimpleNamespace(file=SimpleNamespace(src_uri="site-guide/main-campus/teaching-10.md"),
                               meta={"hide": ["toc"]}, content=self.article, toc=["chapter"])
        navigation.on_page_context({}, page=page)
        self.assertEqual(page.toc, [])
        self.assertEqual(page.content, self.article)
