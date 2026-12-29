"""Vue 的生产入口、树形依赖和深层页面都能在静态部署下使用。"""

import unittest
from pathlib import Path
from urllib.parse import urljoin

from hooks.vue_ui import initial_assets
from selectolax.lexbor import LexborHTMLParser


def campus_pages(site):
    # 登录沙箱只允许最小连接脚本。它不能带站点脚本、统计、导航或分享代码。
    for path in site.rglob("*.html"):
        if path != site / "assets/lexsched/login.html":
            yield path


class CampusUITests(unittest.TestCase):
    def test_login_frame_isolated_from_site_scripts(self):
        root = Path(__file__).resolve().parents[1]
        tree = LexborHTMLParser((root / "docs/assets/lexsched/login.html").read_bytes())
        csp = tree.css_first('meta[http-equiv="Content-Security-Policy"]').attrs['content']
        self.assertIn("default-src 'none'", csp)
        self.assertIn("form-action 'none'", csp)
        self.assertIn("connect-src https://api.lexsched.yanghx.fun;", csp)
        self.assertIn("script-src 'self'", csp)
        self.assertEqual(len(tree.css("script")), 1)
        self.assertTrue(tree.css_first("script").attrs["src"].startswith("connector.js?"))
        self.assertFalse(tree.css("form, iframe, img, a, link, input[name]"))
        self.assertEqual(len(tree.css('input[autocomplete="off"]')), 2)
        self.assertIn('hidden', tree.css_first("body").attrs)

    def test_preload_only_the_startup_graph_and_deduplicate_shared_css(self):
        manifest = {
            "src/main.js": {"file": "campus.js", "imports": ["a", "b"], "dynamicImports": ["later"]},
            "a": {"file": "a.js", "imports": ["base"], "css": ["shared.css"]},
            "b": {"file": "b.js", "imports": ["base"], "css": ["shared.css", "theme.css"]},
            "base": {"file": "vue.js", "css": ["base.css"]},
            "later": {"file": "later.js", "css": ["later.css"]},
        }
        assets = initial_assets(manifest)
        self.assertEqual(assets["entry"], "assets/campus-ui/campus.js")
        self.assertEqual(assets["imports"], ["assets/campus-ui/" + name for name in ("vue.js", "a.js", "b.js")])
        self.assertEqual(assets["styles"], ["assets/campus-ui/" + name for name in ("base.css", "shared.css", "theme.css")])

    def test_home_preloads_only_its_own_dependencies_once(self):
        manifest = {
            "src/main.js": {"file": "main.js", "imports": ["shared"]},
            "shared": {"file": "base.js"},
            "calendar": {"file": "calendar.js"},
            "src/components/DayAgenda.vue": {"file": "today.js", "imports": ["calendar", "shared"]},
            "src/components/HomeScene.vue": {"file": "scene.js", "imports": ["calendar"]},
            "src/components/PlacePreview.vue": {"file": "place.js"},
        }
        assets = initial_assets(manifest)
        self.assertEqual(assets["imports"], ["assets/campus-ui/base.js"])
        self.assertEqual(assets["home"], [f"assets/campus-ui/{f}.js" for f in ("calendar", "today", "scene")])

    def test_combined_component_css_survives_instant_navigation(self):
        manifest = {
            "src/main.js": {"file": "main.js", "dynamicImports": ["later"]},
            "later": {"file": "later.js"},
            "style.css": {"file": "style-hash.css"},
        }
        assets = initial_assets(manifest)
        self.assertEqual(assets["styles"], ["assets/campus-ui/style-hash.css"])
        self.assertEqual(assets["imports"], [])

    def test_every_published_page_loads_same_local_vue_entry(self):
        site = Path(__file__).resolve().parents[1] / "site"
        if not (site / "index.html").exists():
            self.skipTest("请先构建站点")
        entries = set()
        for path in campus_pages(site):
            tree = LexborHTMLParser(path.read_bytes())
            links = tree.css('link[data-campus-ui][rel=modulepreload]')
            self.assertEqual(len(links), 1, path)
            href = links[0].attrs["href"]
            self.assertIn("assets/campus-ui/", href, path)
            self.assertNotIn("//", href, path)
            entries.add(href.split("/")[-1])
            extras = [link.attrs["href"] for link in tree.css("link[data-home-module][rel=modulepreload]")]
            if path == site / "index.html":
                for name in ("DayAgenda-", "HomeScene-"):
                    self.assertTrue(any(name in url for url in extras), name)
                calendar = next(url for url in extras if "javascripts/calendar.js?" in url)
                loader = (site / "javascripts/page-assets.js").read_text(encoding="utf-8")
                self.assertIn("./" + calendar.split("/")[-1], loader)
            else:
                self.assertEqual(extras, [], path)
            self.assertTrue(tree.css('link[rel=stylesheet][href*="assets/campus-ui/"]'), path)
            self.assertTrue(tree.css_first('link[rel=icon][href$="/app-ujn-64.png"]'), path)
            self.assertTrue(tree.css_first('link[rel=apple-touch-icon][href$="/app-ujn-180.png"]'), path)
            self.assertTrue(tree.css_first('.md-header .md-logo img[src$="assets/ujn-logo.webp"]'), path)
            sources = tree.css('.md-header .md-logo source')
            self.assertEqual([s.attrs['srcset'].rsplit('/', 1)[-1] for s in sources],
                             ["app-ujn-128.webp", "app-ujn-128.png"], path)
        self.assertEqual(len(entries), 1)
        folder = site / "assets/campus-ui"
        bundle = (folder / entries.pop()).read_text(encoding="utf-8")
        for name in ("mountShell", "mountAgenda", "mountShortcuts", "mountGuide", "mountCatalog", "mountClubs",
                     "mountTables", "mountCalendar", "mountFinder", "mountOffline", "mountUpdates"):
            self.assertIn(name, bundle)
        styles = list(folder.glob("*.css"))
        self.assertEqual(len(styles), 1, "异步加载的组件样式会在即时导航中丢失")
        css = styles[0].read_text(encoding="utf-8")
        for selector in (".service-categories", ".el-input", ".ujn-home-quick", ".table-grades", ".campus-finder",
                         ".updates-filter"):
            self.assertIn(selector, css)
        notices = (folder / "LICENSES.txt").read_text(encoding="utf-8")
        for dependency in ("@vue/runtime-dom", "element-plus", "@element-plus/icons-vue"):
            self.assertIn(dependency, notices)

    def test_links_share_the_same_logo_under_the_deployment_prefix(self):
        site = Path(__file__).resolve().parents[1] / "site"
        if not (site / "index.html").exists():
            self.skipTest("请先构建站点")
        home = LexborHTMLParser((site / "index.html").read_bytes())
        base = home.css_first('link[rel="canonical"]').attrs["href"]
        image = urljoin(base, "assets/images/app-ujn-512.png")
        for path in campus_pages(site):
            tree = LexborHTMLParser(path.read_bytes())
            if path == site / "404.html":
                self.assertFalse(tree.css('meta[property="og:image"]'), path)
                continue
            canonical = tree.css_first('link[rel="canonical"]').attrs["href"]
            self.assertTrue(canonical.startswith(base), path)
            values = {}
            for prop in ("title", "description", "url", "image", "image:alt", "image:width", "image:height"):
                tags = tree.css(f'meta[property="og:{prop}"]')
                self.assertEqual(len(tags), 1, path)
                values[prop] = tags[0].attrs["content"].strip()
                self.assertTrue(values[prop], path)
            self.assertEqual(values["url"], canonical, path)
            self.assertEqual(values["image"], image, path)
            self.assertEqual((values["image:width"], values["image:height"]), ("512", "512"), path)
            self.assertTrue(tree.css_first('meta[name="twitter:card"][content="summary"]'), path)
