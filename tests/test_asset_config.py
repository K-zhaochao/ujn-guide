"""Configuration regressions which the link checker cannot see in query strings."""
import re
import unittest
from pathlib import Path

import yaml
from mkdocs.config import load_config

ROOT = Path(__file__).resolve().parents[1]

class AssetConfigTests(unittest.TestCase):
    def test_override_templates_have_no_leading_bom(self):
        for template in (ROOT / 'overrides').rglob('*.html'):
            self.assertFalse(template.read_bytes().startswith(b'\xef\xbb\xbf'), str(template))

    def test_no_retired_downloads_or_binary_release_workflow(self):
        self.assertFalse((ROOT / '.github/workflows/build-binaries.yml').exists())
        self.assertFalse(list((ROOT / 'docs/assets/tools').glob('*')))
        self.assertNotIn('standalone.mjs', (ROOT / 'scripts/build_site.py').read_text(encoding='utf-8'))

    def test_css_are_individual_existing_paths(self):
        config = load_config(str(ROOT / "mkdocs.yml"))
        css = config["extra_css"]
        template = (ROOT / "overrides/partials/page-layout.html").read_text(encoding="utf-8")
        scoped = re.findall(r"'(assets/[^']+\.css\?[^']+)'", template)
        self.assertTrue(any(p.startswith("assets/stylesheets/ujn-contributors.css?") for p in scoped))
        self.assertFalse(any("community.css" in path or "ujn-contributors.css" in path for path in css))
        for asset in [*css, *scoped]:
            self.assertNotIn(" - ", asset)
            self.assertTrue((ROOT / "docs" / asset.split("?")[0]).is_file(), asset)

    def test_pages_uses_configured_host_and_full_base_path(self):
        source = (ROOT / ".github/workflows/pages.yml").read_text(encoding="utf-8")
        steps = yaml.load(source, Loader=yaml.BaseLoader)["jobs"]["build"]["steps"]
        config = next(step for step in steps if step.get("uses", "").startswith("actions/configure-pages@"))
        build = next(step for step in steps if step.get("run") == "npm run build")
        self.assertLess(steps.index(config), steps.index(build))
        for host, path in [("ujn.matehub.top", ""), ("example.github.io", ""), ("example.github.io", "/my-guide")]:
            with self.subTest(host=host, path=path):
                prefix = "${{ steps." + config["id"] + ".outputs."
                site = build["env"]["SITE_URL"].replace(prefix + "host }}", host).replace(prefix + "base_path }}", path)
                self.assertEqual(site, f"https://{host}{path}/")

    def test_page_specific_imports_exist_and_are_not_globally_loaded(self):
        config = load_config(str(ROOT / "mkdocs.yml"))
        scripts = {str(asset).split("?")[0] for asset in config["extra_javascript"]}
        docs = ROOT / "docs"
        loader = docs / "javascripts/page-assets.js"
        self.assertIn("javascripts/page-assets.js", scripts)
        imports = re.findall(r"""import\(['"]([^'"]+)['"]\)""", loader.read_text(encoding="utf-8"))
        assets = {(loader.parent / path.split("?")[0]).resolve() for path in imports}
        self.assertIn(docs / "pets/gallery.js", assets)
        self.assertIn(docs / "assets/zongce-calculator/calculator.js", assets)
        for asset in assets:
            self.assertTrue(asset.is_file(), asset)
            self.assertNotIn(asset.relative_to(docs).as_posix(), scripts)

    def test_pages_reuses_verification_once_before_deployment(self):
        workflows = ROOT / ".github/workflows"
        pages = yaml.load((workflows / "pages.yml").read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
        verify = yaml.load((workflows / "verify.yml").read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
        self.assertIn("main", pages["on"]["push"]["branches"])
        self.assertIn("main", verify["on"]["push"]["branches-ignore"])
        self.assertIn("workflow_call", verify["on"])
        self.assertIn("pull_request", verify["on"])
        self.assertEqual(pages["jobs"]["verify"]["uses"], "./.github/workflows/verify.yml")
        self.assertCountEqual(pages["jobs"]["deploy"]["needs"], ["build", "verify"])
        self.assertCountEqual(verify["jobs"]["verify"]["strategy"]["matrix"]["os"],
                              ["ubuntu-latest", "windows-latest"])

    def test_pages_preserves_complete_history_without_grade_api(self):
        source = (ROOT / '.github/workflows/pages.yml').read_text(encoding='utf-8')
        self.assertIn('fetch-depth: 0', source)
        self.assertNotIn('vars.GRADE_EXPORT_API_URL', source)
        template = (ROOT / 'overrides/main.html').read_text(encoding='utf-8')
        self.assertNotIn('id="ujn-grade-config"', template)
        config = (ROOT / 'mkdocs.yml').read_text(encoding='utf8')
        self.assertNotIn('grade-export', config)
        for path in ['docs/tools/grade-export.md', 'docs/javascripts/grade-export.js', 'docs/assets/stylesheets/grade-export.css', 'tools/grade-export', 'tests/grade-export', 'tests/frontend/grade-export.test.js']:
            self.assertFalse((ROOT / path).exists(), path)
        package = (ROOT / 'package.json').read_text(encoding='utf8')
        self.assertNotIn('test:grades', package)
        self.assertNotIn('start:grades', package)

    def test_reader_pages_do_not_contain_developer_verification_notes(self):
        for path in ['docs/tools/index.md', 'docs/changelog.md', 'docs/contribute/index.md']:
            source = (ROOT / path).read_text(encoding='utf-8')
            for phrase in ['公开登录页及加密脚本已核对', '模拟测试不代表学校真实账户验证', '这一页是怎么来的', '纯维护性的改动']:
                self.assertNotIn(phrase, source)
