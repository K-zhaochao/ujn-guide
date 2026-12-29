"""培养方案提取、原件版本和发布页的可访问性。"""

from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from urllib.parse import unquote, urljoin, urlsplit

from selectolax.lexbor import LexborHTMLParser

from hooks import curriculum

ROOT = Path(__file__).resolve().parents[1]


class CurriculumTests(unittest.TestCase):
    def test_replaced_files_do_not_inherit_old_summary(self):
        with TemporaryDirectory() as folder:
            first = Path(folder) / "plan.pdf"
            second = Path(folder) / "plan.docx"
            first.write_bytes(b"old")
            second.write_bytes(b"part")
            record = {"sha256": sha256(b"oldpart").hexdigest(), "credits": "153 学分", "id": "business"}
            self.assertEqual(curriculum.verified(record, [first, second]), record)
            second.write_bytes(b"new")
            self.assertEqual(curriculum.verified(record, [first, second]), {"id": "business"})
            self.assertEqual(curriculum.verified({}, [first]), {})

    def test_source_is_a_local_attachment_and_honors_encoded_space(self):
        page = SimpleNamespace(url=curriculum.DIRECTORY + "example/")
        files = SimpleNamespace(get_file_from_path=lambda path: SimpleNamespace(abs_src_path=path))
        file = curriculum.source(page, files, "../../appendix/培养方案/经济%20学.pdf#page=44")
        self.assertEqual(file.name, "经济 学.pdf")
        for href in ["https://example.com/file.pdf", "/other/plan.pdf", "../diagram.png",
                     "../../appendix/培养方案/经济学.pdf#page=0"]:
            with self.subTest(href=href), self.assertRaises(ValueError):
                curriculum.source(page, files, href)

    def test_reviewed_records_are_complete_and_use_stable_ids(self):
        records = json.loads(curriculum.FACTS.read_text(encoding="utf-8"))
        self.assertEqual(len({record["id"] for record in records.values()}), len(records))
        for name, record in records.items():
            with self.subTest(name=name):
                self.assertRegex(record["sha256"], r"^[a-f0-9]{64}$")
                self.assertRegex(record["id"], r"^[a-z0-9-]+$")
                if record.get("collection"):
                    continue
                self.assertRegex(record["length"], r"^\d年$")
                self.assertRegex(record["credits"], r"\d 学分$")
                if "courses" in record:
                    self.assertNotIn("主要实践", record["courses"])
                    self.assertNotIn("�", record["courses"])
                    self.assertTrue(record["degree"].endswith("学士"))

    def test_published_index_links_to_every_source_and_direction(self):
        root = ROOT / "site" / curriculum.DIRECTORY
        if not (root / "index.html").exists():
            self.skipTest("请先构建站点")
        programs = json.loads((root / "programs.json").read_text(encoding="utf-8"))
        self.assertEqual(len({item["url"] for item in programs}), len(programs))
        self.assertGreaterEqual(len({item["school"] for item in programs}), 18)
        self.assertGreaterEqual(sum(not item.get("collection") for item in programs), 76)
        self.assertGreaterEqual(sum("courses" in item for item in programs), 74)
        all_files = ROOT / "docs" / curriculum.ATTACHMENTS
        expected = {p.relative_to(all_files).as_posix() for p in all_files.rglob("*")
                    if p.suffix.lower() in (".pdf", ".docx", ".webp")}
        found = set()
        for page in root.glob("*/index.html"):
            dom = LexborHTMLParser(page.read_text(encoding="utf-8"))
            self.assertIsNone(dom.css_first(".ujn-program-pending"), page)
            targets = [link.attrs["href"] for link in dom.css(".ujn-program-files a[href]")]
            targets += [img.attrs["src"] for img in dom.css('.ujn-page .glightbox img[width][height][loading=lazy]')]
            for href in targets:
                if href.startswith("#"):
                    continue
                path = unquote(urlsplit(urljoin(curriculum.DIRECTORY + page.parent.name + "/", href)).path)
                found.add(path.removeprefix(curriculum.ATTACHMENTS))
            for program in programs:
                path, anchor = program["url"].split("#")
                if path == page.parent.name + "/":
                    heading = dom.css_first(f'[data-program] h2[id="{anchor}"]')
                    self.assertEqual(heading.text(strip=True), program["name"])
                    self.assertEqual(program["fileUrls"],
                                     [a.attrs["href"] for a in heading.parent.css(".ujn-program-files a")])
                    self.assertEqual(len(program["fileUrls"]), len(program["files"]))
        self.assertEqual(found, expected)
        by_name = {p["name"]: p for p in programs}
        self.assertIn("第 44 页", by_name["经济学"]["files"][0])
        self.assertIn("本科阶段", by_name["特殊教育（专本贯通 3+2）"]["credits"])
        self.assertEqual(len(by_name["体育教育"]["files"]), 2)
        self.assertEqual(by_name["旅游管理"]["code"], "120901K")
        self.assertIn("数据结构", by_name["计算机科学与技术"]["courses"])
        self.assertIn("水文与水资源工程", by_name)
        self.assertIn("大数据管理与应用", by_name)
