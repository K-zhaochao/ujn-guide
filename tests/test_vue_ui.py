"""Vue 的生产入口、树形依赖和深层页面都能在静态部署下使用。"""

import unittest
from pathlib import Path

from hooks.vue_ui import initial_assets
from selectolax.lexbor import LexborHTMLParser


class CampusUITests(unittest.TestCase):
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
        for path in site.rglob("*.html"):
            tree = LexborHTMLParser(path.read_bytes())
            links = tree.css('link[data-campus-ui][rel=modulepreload]')
            self.assertEqual(len(links), 1, path)
            href = links[0].attrs["href"]
            self.assertIn("assets/campus-ui/", href, path)
            self.assertNotIn("//", href, path)
            entries.add(href.split("/")[-1])
            self.assertTrue(tree.css('link[rel=stylesheet][href*="assets/campus-ui/"]'), path)
            self.assertTrue(tree.css_first('link[rel=icon][href$="/app-ujn-64.png"]'), path)
            self.assertTrue(tree.css_first('link[rel=apple-touch-icon][href$="/app-ujn-180.png"]'), path)
            self.assertTrue(tree.css_first('.md-header .md-logo img[src$="assets/ujn-logo.webp"]'), path)
            self.assertTrue(tree.css_first('.md-header .md-logo source[srcset$="/app-ujn-128.png"]'), path)
        self.assertEqual(len(entries), 1)
        folder = site / "assets/campus-ui"
        bundle = (folder / entries.pop()).read_text(encoding="utf-8")
        for name in ("mountShell", "mountAgenda", "mountShortcuts", "mountGuide", "mountCatalog", "mountClubs",
                     "mountTables", "mountCalendar", "mountFinder"):
            self.assertIn(name, bundle)
        styles = list(folder.glob("*.css"))
        self.assertEqual(len(styles), 1, "异步加载的组件样式会在即时导航中丢失")
        css = styles[0].read_text(encoding="utf-8")
        for selector in (".service-categories", ".el-input", ".ujn-home-quick", ".table-grades", ".campus-finder"):
            self.assertIn(selector, css)
        notices = (folder / "LICENSES.txt").read_text(encoding="utf-8")
        for dependency in ("@vue/runtime-dom", "element-plus", "@element-plus/icons-vue"):
            self.assertIn(dependency, notices)
