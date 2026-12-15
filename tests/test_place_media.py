"""地点通页面构建后的地图、外链和照片。"""

from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from urllib.parse import quote

from selectolax.lexbor import LexborHTMLParser

from hooks.place_media import Image, on_page_content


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

    @unittest.skipIf(Image is None, "图片尺寸需要 Pillow")
    def test_local_webp_retains_lightbox_and_authored_attributes(self):
        path = "assets/images/地点通/学36&学37.webp"
        url = "../../../" + quote(path) + "?v=1"
        with TemporaryDirectory() as directory:
            image = Path(directory) / "large.webp"
            Image.new("RGB", (120, 80)).save(image)
            files = SimpleNamespace(get_file_from_path={path: SimpleNamespace(abs_src_path=image)}.get)
            html = (f'<a class="glightbox" href="{url}"><img src="{url}"></a>'
                    f'<img src="{url}" width="80" loading="eager">')
            tree = LexborHTMLParser(on_page_content(html, page=self.page, files=files))
            self.assertEqual(tree.css_first("a.glightbox").attrs["href"], url)
            first, second = tree.css("img")
            self.assertEqual(first.attributes, dict(src=url, width="120", height="80", loading="lazy"))
            self.assertEqual(second.attributes, dict(src=url, width="80", loading="eager"))

    def test_lazy_loading_without_pillow(self):
        html = '<img src="../../../assets/images/地点通/学1.webp">'
        with patch("hooks.place_media.Image", None):
            self.assertIn('loading="lazy"', on_page_content(html, page=self.page, files=None))
