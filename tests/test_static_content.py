"""发布后不依赖实时网络的公式、流程图和离线包。"""

from base64 import b64decode
from gzip import decompress
from hashlib import sha256
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unittest
from urllib.parse import unquote

from selectolax.lexbor import LexborHTMLParser

from hooks import mathml, offline
from hooks.place_media import webp_size

ROOT = Path(__file__).resolve().parents[1]


class StaticContentTests(unittest.TestCase):
    def test_markdown_tables_do_not_silently_truncate_nonempty_cells(self):
        # Markdown 直接丢弃多于表头列数的内容，比如体测申请表的签名栏。
        for path in (ROOT / "docs").rglob("*.md"):
            width = None
            previous = []
            fence = ""
            for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                line = line.strip()
                if fence:
                    if line.startswith(fence):
                        fence = ""
                    continue
                if line.startswith(("```", "~~~")):
                    fence = line[:3]
                if not line.startswith("|") or not line.endswith("|"):
                    previous = []
                    width = None
                    continue
                cells = re.split(r"(?<!\\)\|", line[1:-1])
                if previous and all(re.fullmatch(r":?-+:?", cell.strip()) for cell in cells):
                    width = len(previous)
                if width:
                    self.assertFalse(any(cell.strip() for cell in cells[width:]),
                                     f"{path}:{line_no} 表头共 {width} 列，多出的内容会丢失")
                previous = cells

    def test_form_signatures_and_recommendation_score_groups_survive_publishing(self):
        site = ROOT / "site"
        if not (site / "index.html").exists():
            self.skipTest("请先构建站点")
        form = next(site.rglob("附件 免予执行《国家学生体质健康标准》申请表/index.html"))
        doc = LexborHTMLParser(form.read_bytes())
        self.assertEqual([n.text() for n in doc.css('.ujn-page table[data-paper-form] th')], ['姓名', '性别', '学号'])
        self.assertEqual([n.text() for n in doc.css('.ujn-page td') if '签字' in n.text()], ['体育教师签字', '家长签字'])
        score = next(site.rglob("附件 济南大学推免生附加分值表/index.html"))
        table = LexborHTMLParser(score.read_bytes()).css_first("table[data-recommendation]")
        self.assertEqual([x.text() for x in table.css("thead th")],
                         ["序号", "类别", "细分项", "附加分值标准（分）", "一类", "二类"])
        self.assertEqual([x.text() for x in table.css('tbody tr:first-child td')][-2:], ["30", "15"])
        self.assertEqual(len(table.css("tbody tr")), 9)

    def test_both_library_guides_and_older_faqs_use_verified_school_links(self):
        for campus, location in (("main", "二楼大厅东南角"), ("shungeng", "二楼西北角")):
            base = ROOT / "docs/site-guide" / (campus + "-campus")
            for file in ("library-faq.md", "library-guide.md", "图书馆须知与问答/图书馆常见问题.md"):
                with self.subTest(campus=campus, file=file):
                    text = (base / file).read_text(encoding="utf-8")
                    self.assertIn("https://seat.ujn.edu.cn/", text)
                    self.assertIn("https://library.ujn.edu.cn/bgfw/zzwy.htm", text)
                    self.assertIn(location, text)
                    self.assertIn("tools/support.md#remote", text)
                    self.assertNotIn("seat.uin.", text)
                    self.assertNotIn("身份证后", text)
                    self.assertNotIn("抢课", text)

    def test_published_pages_contain_a_single_document(self):
        site = ROOT / "site"
        if not (site / "index.html").is_file():
            self.skipTest("请先构建站点")
        for path in site.rglob("*.html"):
            text = path.read_text(encoding="utf-8")
            for tag in ("html", "head", "body"):
                self.assertEqual(text.count(f"</{tag}>"), 1, (path, tag))

    def test_mathml_preserves_tex_and_only_handles_math(self):
        tex = r'\[\text{GPA} = \frac{\sum (\text{绩点} \times \text{学分})}{\sum \text{学分}}\]'
        html = '<p>正文</p><div class="arithmatex">' + tex + '</div>'
        page = LexborHTMLParser(mathml.on_page_content(html))
        self.assertEqual(page.css_first('.ujn-math').attrs['data-ujn-tex'], tex)
        self.assertIsNotNone(page.css_first('div.ujn-math math[display=block] mfrac'))
        self.assertEqual(page.css_first("p").text(), "正文")
        inline = r'<span class="arithmatex">\(17 \le x &lt; 24\)</span>'
        self.assertIn('display="inline"', mathml.on_page_content(inline))
        for raw in ['<pre>&lt;div class="arithmatex"&gt;</pre>',
                    r'<span class="arithmatex">\(\unknownmacro\)</span>']:
            self.assertEqual(mathml.on_page_content(raw), raw)
        self.assertFalse(mathml.simple_mathml('<math xmlns="http://www.w3.org/1998/Math/MathML">'
                                             '<mi href="https://example.com">x</mi></math>'))

    def test_credit_policy_displays_both_equations_as_scrollable_blocks(self):
        policy = ROOT / "site/green-book/academic/appendix/济南大学本科学生学分制管理暂行规定/index.html"
        if not policy.is_file():
            self.skipTest("请先构建站点")
        html = policy.read_text(encoding="utf-8")
        self.assertNotIn('$<span class="ujn-math"', html)
        self.assertEqual(len(LexborHTMLParser(html).css('div.ujn-math math[display=block]')), 2)

    def test_only_selected_public_files_are_packed_and_bytes_are_reproducible(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            items = {
                "index.html": "首页".encode(), "指南 & 规则/index.html": "备忘\n小节".encode(),
                "pagefind/fragment/a.pf_fragment": bytes(range(256)),
                "site-guide/finder.json": b"[]", "assets/fonts/demo.woff2": b"\0test",
                "assets/album/large.webp": b"image", "temp/private.txt": b"no",
                "campus-sw.js": b"skip", "test.pdf": b"no", "ignored.map": b"no",
            }
            for name, data in items.items():
                dest = root / name
                dest.parent.mkdir(exist_ok=True, parents=True)
                dest.write_bytes(data)
            info = offline.build_package(root)
            binary = (root / "campus-pack.bin").read_bytes()
            self.assertEqual(info["version"], sha256(binary).hexdigest())
            self.assertEqual(info["files"], 5)
            self.assertEqual(info["pages"], 2)
            self.assertEqual(info["download"], len(binary))
            self.assertEqual(info, offline.build_package(root))
            self.assertEqual(binary, (root / "campus-pack.bin").read_bytes())
            rows = [json.loads(line) for line in decompress(binary).splitlines()]
            length = 0
            for url, mime, body in rows:
                path = unquote(url)
                self.assertNotIn(" ", url)
                if mime.startswith("text/html"):
                    path += "index.html"
                data = body.encode() if "charset=utf-8" in mime else b64decode(body)
                self.assertEqual(data, items[path])
                length += len(data)
            self.assertEqual(length, info["size"])
            with self.assertRaisesRegex(ValueError, 'Pagefind'):
                offline.on_post_build({"site_dir": root})

    def test_published_offline_pack_includes_all_pages_and_search(self):
        site = ROOT / "site"
        if not (site / "index.html").exists():
            self.skipTest("还没有构建产物")
        info = json.loads((site / "campus-pack.json").read_text(encoding="utf-8"))
        payload = (site / "campus-pack.bin").read_bytes()
        self.assertEqual(info["version"], sha256(payload).hexdigest())
        paths = {unquote(json.loads(line)[0]) for line in decompress(payload).splitlines()}
        self.assertEqual(info["files"], len(paths))
        components = {file.relative_to(site).as_posix() for file in (site / "assets/campus-ui").iterdir() if file.is_file()}
        self.assertIn("assets/campus-ui/LICENSES.txt", components)
        self.assertTrue(components.issubset(paths), components - paths)
        manifest = json.loads((site / "manifest.webmanifest").read_text(encoding="utf-8"))
        icons = {icon["src"]: icon for icon in manifest["icons"]}
        self.assertEqual(icons["assets/images/app-ujn-maskable.png"]["purpose"], "maskable")
        for kind in (64, 128, 180, 192, 512, "maskable"):
            name = f"assets/images/app-ujn-{kind}.png"
            self.assertIn(name, paths)
            size = 512 if kind == "maskable" else kind
            header = (site / name).read_bytes()[:24]
            self.assertEqual(header[:8], b"\x89PNG\r\n\x1a\n")
            self.assertEqual(header[16:24], size.to_bytes(4, "big") * 2)
            if size >= 192:
                self.assertEqual(icons[name]["sizes"], f"{size}x{size}")
        # 服务工作线程只代理明确收录的静态 JSON，防止有文件却无法断网查询。
        worker = (site / 'campus-sw.js').read_text(encoding='utf-8')
        for path in paths:
            if path.endswith('.json'):
                self.assertIn(f"'{path}'", worker)
        pages = {page.relative_to(site).as_posix().removesuffix("index.html") for page in site.rglob("index.html")}
        self.assertEqual({p for p in paths if not p or p.endswith("/")}, pages)
        self.assertEqual(info["pages"], len(pages))
        for required in ["manifest.webmanifest", "phone-book/finder.json", "site-guide/finder.json", "clubs/finder.json",
                         "pagefind/pagefind-entry.json", "pagefind/pagefind-worker.js", "sitemap.xml",
                         "assets/images/map-main.svg", "javascripts/timetable.js", "javascripts/schedule-clock.js",
                         "assets/library/catalogue.json",
                         "assets/stylesheets/calendar-export.css", "javascripts/calendar-export.js",
                         "javascripts/academic-calendar.js",
                         "assets/stylesheets/grade-import.css", "javascripts/grade-import.js",
                         "javascripts/grade-data.js", "javascripts/course-text.js",
                         "javascripts/backup.js", "javascripts/workbook.js", "assets/workbook/fflate.js",
                         "assets/workbook/fflate-LICENSE.txt", "javascripts/photos.js",
                         "javascripts/room-plan.js", "javascripts/room-index.js", "assets/stylesheets/room-plan.css",
                         "javascripts/curriculum.js", "green-book/academic/curriculum/programs.json",
                         "javascripts/study.js", "javascripts/study-time.js", "assets/stylesheets/study.css",
                         "site-guide/main-campus/library-shelves/rooms.json", "javascripts/shelves.js",
                         "assets/stylesheets/shelves.css", "javascripts/support.js", "assets/stylesheets/support.css",
                         "assets/stylesheets/curriculum.css",
                         "javascripts/major-names.js", "javascripts/transfer.js",
                         "assets/stylesheets/transfer.css",
                         "assets/javascripts/glightbox.min.js", "assets/stylesheets/glightbox.min.css"]:
            self.assertIn(required, paths)
        for ending in [".pf_index", ".pf_filter", ".pf_meta", ".pf_fragment", ".pagefind"]:
            self.assertTrue(any(p.endswith(ending) for p in paths))
        self.assertNotIn("campus-sw.js", paths)
        self.assertFalse(any(path.startswith(("assets/place-previews/", "assets/pet-previews/")) for path in paths))
        self.assertIn("assets/images/app-ujn-128.webp", paths)
        self.assertIn("assets/images/library-dusk-sm.webp", paths)
        for unused in ("app-192.png", "app-512.png", "library-dusk.webp"):
            self.assertTrue((site / "assets/images" / unused).is_file())
            self.assertNotIn("assets/images/" + unused, paths)
        for pattern in ("assets/images/sections/*.webp", "assets/images/campus-edition-*.webp", "assets/images/校历/*.webp"):
            covers = {p.relative_to(site).as_posix() for p in site.glob(pattern)}
            self.assertTrue(covers and covers.issubset(paths))
        thumbs = {p.relative_to(site).as_posix() for p in (site / "assets/place-thumbs").glob("*.webp")}
        self.assertTrue(thumbs)
        self.assertEqual({p for p in paths if p.startswith("assets/place-thumbs/")}, thumbs)
        for path in thumbs:
            self.assertEqual(webp_size(site / path), (176, 132))
            self.assertLess((site / path).stat().st_size, 32 * 1024)
        home = (site / "index.html").read_text(encoding="utf-8")
        photos = (site / "site-guide/main-campus/teaching-10/index.html").read_text(encoding="utf-8")
        self.assertNotIn("glightbox.min", home)
        self.assertNotIn("glightbox.min.js", photos)
        self.assertIn('class="glightbox"', photos)
        self.assertIn("glightbox.min.css", photos)
        self.assertIn("data-room-plan", photos)
        self.assertIn("room-plan.css", photos)
        self.assertNotIn('data-md-component="toc"', photos)
        self.assertFalse(any(path.endswith((".pdf", ".map", ".docx")) for path in paths))
        for path, count in [("appeal", 1), ("academic/postgraduate-recommendation", 1),
                            ("scholarship/honor-award", 1), ("scholarship/innovation", 3),
                            ("youth-league/recommendation", 2)]:
            source = (site / "green-book" / path / "index.html").read_text(encoding="utf-8")
            self.assertNotIn("unpkg.com/mermaid", source)
            self.assertEqual(len(LexborHTMLParser(source).css(".ujn-steps > ol")), count)
        rules = (site / "green-book/academic/score-rules/index.html").read_text(encoding="utf-8")
        self.assertIsNotNone(LexborHTMLParser(rules).css_first(".ujn-math math mfrac"))
