"""地点通页面构建后的地图、外链和照片。"""

from pathlib import Path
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

    def test_map_is_inert_but_link_and_title_survive(self):
        url = "https://uri.amap.com/search?query=学1&amp;city=济南"
        result = on_page_content(
            f'<details><summary>📍 查看学1地图</summary><div class="iframe-wrapper">'
            f'<iframe src="{url}" allowfullscreen></iframe></div>'
            f'<a href="{url}">打开地图</a></details>', page=self.page, files=None,
        )
        self.assertIn('<template data-ujn-map=""><div class="iframe-wrapper">', result)
        self.assertIn(f'<iframe src="{url}"', result)
        self.assertIn('title="高德地图 · 学1"', result)
        self.assertIn(f'</template><a href="{url}">打开地图</a>', result)

    def test_map_uses_page_name_when_summary_has_no_place(self):
        html = ('<details open><summary>📍 在高德地图中查看</summary><div class="iframe-wrapper">'
                '<iframe src="https://surl.amap.com/x"></iframe></div></details>')
        self.assertIn('title="高德地图 · 主校区"', on_page_content(html, page=self.page, files=None))
        self.page.file.src_uri = "other/index.md"
        self.assertEqual(html, on_page_content(html, page=self.page, files=None))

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
            self.assertEqual(first.attributes, dict(src=url, width="120", height="80", loading="lazy"))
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
