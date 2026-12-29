"""地点通页面构建后的地图、外链和照片。"""

from html import unescape
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from urllib.parse import quote, unquote, urljoin

from selectolax.lexbor import LexborHTMLParser

from hooks.place_media import on_page_content, webp_size


class PlaceMediaTests(unittest.TestCase):
    def setUp(self):
        self.page = SimpleNamespace(
            file=SimpleNamespace(src_uri="site-guide/main-campus/dormitories.md"),
            url="site-guide/main-campus/dormitories/", title="主校区",
        )

    def test_map_uses_local_plan_and_keeps_external_navigation(self):
        url = "https://uri.amap.com/search?query=学1&amp;city=济南"
        result = on_page_content(
            f'<details><summary>📍 查看学1地图</summary><div class="iframe-wrapper">'
            f'<iframe src="{url}" allowfullscreen></iframe></div>'
            f'<p><a href="{url}">🔗 打开地图</a></p><p>位置说明</p></details>', page=self.page, files=None,
        )
        tree = LexborHTMLParser(result)
        self.assertFalse(tree.css("iframe"))
        self.assertTrue(tree.css_first('[data-ujn-map="main"] img').attrs["src"].endswith("map-main.svg"))
        self.assertEqual(tree.css_first("[data-point]").attrs["data-point"], "main-d1")
        self.assertEqual(tree.css_first(".place-links a").attrs["href"], "../../map/#main-d1")
        external = tree.css_first('a[target="_blank"]')
        self.assertEqual(external.attrs["href"], unescape(url))
        self.assertIn("noopener", external.attrs["rel"])
        self.assertEqual(external.text(), "打开地图")
        self.assertEqual([p.text() for p in tree.css("details > p")], ["位置说明"])

    def test_map_uses_page_name_when_summary_has_no_place(self):
        html = ('<details open><summary>📍 在高德地图中查看</summary><div class="iframe-wrapper">'
                '<iframe src="https://surl.amap.com/x"></iframe></div></details>')
        result = on_page_content(html, page=self.page, files=None)
        self.assertIn("<summary>查看主校区地图</summary>", result)
        self.assertIn('href="../../map/#main"', result)
        self.assertIn('href="https://surl.amap.com/x"', result)
        self.page.file.src_uri = "other/index.md"
        self.assertEqual(html, on_page_content(html, page=self.page, files=None))

    def test_every_campus_embed_has_a_plan_and_original_link(self):
        root = Path(__file__).resolve().parents[1]
        site = root / "site"
        if not (site / "site-guide/index.html").is_file():
            self.skipTest("请先构建站点")
        count = 0
        for source in (root / "docs/site-guide").glob("*-campus/*.md"):
            links = re.findall(r'<iframe src="(https://(?:uri|surl)\.amap\.com/[^"]+)"',
                               source.read_text(encoding="utf-8"))
            if not links:
                continue
            count += len(links)
            path = source.relative_to(root / "docs").with_suffix("")
            html = site / (path.parent if path.name == "index" else path) / "index.html"
            tree = LexborHTMLParser(html.read_bytes())
            with self.subTest(source=source.name):
                self.assertFalse(tree.css('iframe[src*="amap.com"]'))
                views = tree.css("details .place-view")
                self.assertEqual(len(views), len(links))
                self.assertEqual([unquote(a.attrs["href"]) for a in tree.css(".place-links a[target]")],
                                 [unescape(link) for link in links])
                for view in views:
                    self.assertTrue(view.css_first("img").attrs["src"].endswith(".svg"))
                    self.assertTrue((html.parent / unquote(view.attrs["data-original"])).is_file())
                    pins = [p.attrs["data-point"] for p in view.css("[data-point]")]
                    targets = [a.attrs["href"].split("#")[-1] for a in view.parent.css("a:not([target])")]
                    self.assertEqual(targets, pins or [view.attrs["data-ujn-map"]])
                    summary = view.parent.parent.css_first("summary").text(strip=True)
                    if not pins and source.stem != "index":
                        self.assertTrue(view.parent.css(".place-note"))
                    if source.parent.name == "main-campus":
                        if "小吃街" in summary:
                            self.assertEqual(pins, ["main-t9"])
                            self.assertIn("九教东北侧", view.parent.css_first(".place-note").text())
                        if "迎旭桥" in summary:
                            self.assertFalse(pins)
                            self.assertIsNotNone(view.parent.parent.css_first('a[href^="https://3d."]'))
                        for title, expected in [("第2教学楼", ["main-t2"]), ("学25", ["main-d25"]),
                                                ("学28", ["main-d28"]), ("学36 & 学37", ["main-d36", "main-d37"]),
                                                ("南苑邮政快递站", [])]:
                            if title in summary:
                                self.assertEqual(pins, expected)
        self.assertGreaterEqual(count, 122)

    def test_unrelated_embeds_and_icons_are_untouched(self):
        html = ('<details><div class="iframe-wrapper"><iframe src="https://example.org/map"></iframe>'
                '</div></details><img src="https://example.org/icon.svg">')
        self.assertEqual(html, on_page_content(html, page=self.page, files=None))

    def test_all_webp_canvas_formats_and_invalid_headers(self):
        with TemporaryDirectory() as directory:
            image = Path(directory) / "test.webp"
            for kind, data in [
                (b"VP8 ", b"\0\0\0\x9d\x01\x2a\x77\x01\x2c\x01"),
                (b"VP8L", b"\x2f" + (374 | (299 << 14)).to_bytes(4, "little")),
                (b"VP8X", b"\0\0\0\0\x76\x01\0\x2b\x01\0"),
            ]:
                header = b"RIFF" + bytes(4) + b"WEBP" + kind + bytes(4) + data
                image.write_bytes(header)
                self.assertEqual(webp_size(image), (375, 300))
                image.write_bytes(header[:-1])
                with self.assertRaises(ValueError):
                    webp_size(image)

    def test_local_webp_retains_lightbox_and_authored_attributes(self):
        path = "assets/images/地点通/学36&学37.webp"
        url = "../../../" + quote(path) + "?v=1"
        with TemporaryDirectory() as directory:
            image = Path(directory) / "large.webp"
            image.write_bytes(b"RIFF" + bytes(4) + b"WEBPVP8X" + bytes(8) + b"\x77\0\0\x4f\0\0")
            files = SimpleNamespace(get_file_from_path={path: SimpleNamespace(abs_src_path=image)}.get)
            html = (f'<a class="glightbox" href="{url}"><img src="{url}"></a>'
                    f'<img src="{url}" width="80" loading="eager">')
            tree = LexborHTMLParser(on_page_content(html, page=self.page, files=files))
            self.assertEqual(tree.css_first("a.glightbox").attrs["href"], url)
            first, second = tree.css("img")
            self.assertEqual(first.attributes, dict(src=url, width="120", height="80", loading="lazy", decoding="async"))
            self.assertEqual(second.attributes, dict(src=url, width="80", loading="eager"))

    def test_lazy_loading_without_file_information(self):
        html = '<img src="../../../assets/images/地点通/学1.webp">'
        self.assertIn('loading="lazy"', on_page_content(html, page=self.page, files=None))

    def test_published_photos_use_smaller_previews_but_keep_floor_plans_and_gallery_sources(self):
        site = Path(__file__).resolve().parents[1] / "site"
        if not (site / "site-guide/index.html").is_file():
            self.skipTest("请先构建站点")
        previews = set()
        floors = set()
        for page in (site / "site-guide").rglob("index.html"):
            tree = LexborHTMLParser(page.read_text(encoding="utf-8"))
            path = page.relative_to(site).as_posix()
            for image in tree.css("a.glightbox img[src]"):
                source = site / unquote(urljoin(path, image.parent.attrs["href"]))
                preview = site / unquote(urljoin(path, image.attrs["src"]))
                if "内部地图" in str(source):
                    self.assertEqual(source, preview)
                    floors.add(source)
                if "place-previews" not in preview.parts:
                    continue
                previews.add(preview)
                self.assertLess(preview.stat().st_size, source.stat().st_size)
                w, h = webp_size(preview)
                self.assertLessEqual(w, 960)
                self.assertEqual((image.attrs["width"], image.attrs["height"]), (str(w), str(h)))
                self.assertEqual(image.attrs["loading"], "lazy")
        self.assertGreaterEqual(len(previews), 160)
        self.assertEqual(len(floors), 6)


    def test_responsive_images_describe_real_pixels_and_preserve_all_album_sources(self):
        site = Path(__file__).resolve().parents[1] / "site"
        if not (site / "pets/index.html").is_file():
            self.skipTest("请先构建站点")

        def resolve(page, src):
            return site / unquote(urljoin(page.relative_to(site).as_posix(), src))

        album = {}
        for section in ["site-guide", "pets/cats"]:
            for page in (site / section).rglob("index.html"):
                tree = LexborHTMLParser(page.read_bytes())
                for image in tree.css("a.glightbox img[src]"):
                    original = resolve(page, image.parent.attrs["href"])
                    preview = resolve(page, image.attrs["src"])
                    if section == "pets/cats":
                        self.assertTrue(original.is_file())
                        self.assertEqual(webp_size(preview), (int(image.attrs["width"]), int(image.attrs["height"])))
                        self.assertEqual(image.attrs["decoding"], "async")
                        album[original] = preview
                    srcset = image.attrs.get("srcset", "")
                    if "内部地图" in str(original):
                        self.assertFalse(srcset)
                    if original.name.endswith("校区地图.webp"):
                        self.assertFalse(srcset)
                        self.assertIn("data-ujn-diagram", image.parent.attributes)
                        self.assertGreaterEqual(webp_size(preview)[0], 960)
                    elif "place-previews" in preview.parts:
                        self.assertTrue(srcset)
                    if not srcset:
                        continue
                    self.assertTrue(image.attrs["sizes"].startswith("auto, "))
                    widths = []
                    for candidate in srcset.split(", "):
                        url, descriptor = candidate.rsplit(" ", 1)
                        variant = resolve(page, url)
                        width, height = webp_size(variant)
                        widths.append(width)
                        self.assertEqual(descriptor, f"{width}w")
                        self.assertLessEqual(width, 960)
                        self.assertLessEqual(height, 1600)
                        if variant != original:
                            self.assertLess(variant.stat().st_size, original.stat().st_size)
                    self.assertEqual(widths, sorted(set(widths)))
                    self.assertEqual(variant, preview)

        index = site / "pets/index.html"
        tree = LexborHTMLParser(index.read_bytes())
        photos = set()
        compact = 0
        for card in tree.css("#pet-deck .pet-card"):
            originals = card.attrs["data-photos"].split("|")
            previews = card.attrs.get("data-previews", card.attrs["data-photos"]).split("|")
            self.assertEqual(len(originals), len(previews))
            for url, small in zip(originals, previews, strict=True):
                original, preview = resolve(index, url), resolve(index, small)
                self.assertEqual(album[original], preview)
                photos.add(original)
            photo = card.css_first("img[data-pet-src]")
            self.assertNotIn("src", photo.attributes, "隐藏卡片不应提前下载")
            self.assertNotIn("srcset", photo.attributes)
            self.assertEqual(photo.attrs["data-pet-src"], card.css_first("noscript img").attrs["src"])
            cover = resolve(index, photo.attrs["data-pet-src"])
            self.assertEqual((int(photo.attrs["width"]), int(photo.attrs["height"])), webp_size(cover))
            first = resolve(index, originals[0])
            self.assertLessEqual(cover.stat().st_size, (first.parent / "thumbs" / first.name).stat().st_size)
            compact += "pet-previews" in cover.parts
        self.assertEqual(photos, set(album))
        self.assertGreaterEqual(len(photos), 93)
        self.assertGreaterEqual(compact, 30)

    def test_homepage_photo_sizes_and_small_logo(self):
        root = Path(__file__).resolve().parents[1] / "site/assets/images"
        if not root.is_dir():
            self.skipTest("请先构建站点")
        self.assertEqual(webp_size(root / "app-ujn-128.webp"), (128, 128))
        self.assertLess((root / "app-ujn-128.webp").stat().st_size, (root / "app-ujn-128.png").stat().st_size)
        for name in ("library", "track", "square"):
            for suffix, width in (("-sm", 400), ("-md", 720), ("", 960)):
                size = webp_size(root / f"campus-edition-{name}{suffix}.webp")
                self.assertEqual(size[0], width)
