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
        self.assertEqual(len(entries), 1)
        folder = site / "assets/campus-ui"
        bundle = (folder / entries.pop()).read_text(encoding="utf-8")
        for name in ("mountShell", "mountAgenda", "mountShortcuts", "mountGuide", "mountCatalog"):
            self.assertIn(name, bundle)
        notices = (folder / "LICENSES.txt").read_text(encoding="utf-8")
        for dependency in ("@vue/runtime-dom", "element-plus", "@element-plus/icons-vue"):
            self.assertIn(dependency, notices)
