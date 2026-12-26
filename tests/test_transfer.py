"""转专业汇总必须能回到对应年级、学院和专业，不能混淆数字的含义。"""

import re
from pathlib import Path
from types import SimpleNamespace
import unittest

from selectolax.lexbor import LexborHTMLParser

from hooks import transfer

ROOT = Path(__file__).resolve().parents[1]


def example():
    return (
        '<div class="ujn-page"><h2 id="school">信息学院</h2><h3 id="cs">计科专业</h3>\n'
        '<table><thead><tr><th>专业或大类</th><th>2024级在校生人数</th><th>拟接收计划人数</th>'
        '</tr></thead><tbody><tr><td>计算机类</td><td>194</td><td>11</td></tr></tbody></table>'
        '<table><tr><td>其他课程表</td></tr></table></div>'
    )


class TransferTests(unittest.TestCase):
    def test_headings_and_numbers_must_be_unambiguous(self):
        records = transfer.read_plans(LexborHTMLParser(example()), 2025)
        self.assertEqual(records, {("信息学院", "计科"): ("计算机类", "11", "cs")})
        for html in [
            example().replace("2024级", "2023级"),
            example().replace("11", ""),
            example().replace("11", "计划未定"),
            example().replace("11", "1940"),
            example().replace("194", "1"),
            example().replace("专业或大类", "拟接收计划人数"),
            example().replace('</h3>', '</h3><p>缺表</p>'),
            example() + example(),
        ]:
            with self.assertRaises(ValueError):
                transfer.read_plans(LexborHTMLParser(html), 2025)

    def test_same_college_references_are_clickable_and_never_cross_schools(self):
        page = SimpleNamespace(file=SimpleNamespace(src_uri=transfer.FOLDER + "2024-2025-2.md"))
        html = example().removeprefix('<div class="ujn-page">').removesuffix("</div>")
        html += "<p>与计科专业要求完全一致。另有附加条件。</p>"
        article = LexborHTMLParser(transfer.on_page_content(html, page=page))
        self.assertEqual(article.css_first("p a").attrs["href"], "#cs")
        self.assertIn("另有附加条件", article.css_first("p").text())
        self.assertEqual(len(article.css(".ujn-transfer-plan")), 1)
        self.assertEqual(article.css_first("[data-history-link]").attrs["data-history-link"], "计科")
        with self.assertRaises(ValueError):
            transfer.on_page_content(html.replace("<p>与", '<h2 id="biz">商学院</h2><p>与'), page=page)

    def test_missing_year_differs_from_a_plan_of_zero_and_links_are_local(self):
        link = "https://jwc.ujn.edu.cn/system/_content/download.jsp?urltype=news.DownloadAttachUrl"
        data = {"人工智能": {2025: ("电子信息类", "0", "ai")}}
        content = LexborHTMLParser(transfer.group_html("信息学院", link, data))
        text = content.css_first(".ujn-transfer-row").text()
        self.assertIn("2025 春 · 0 人", text)
        self.assertIn("2024 春 · 未收录", text)
        self.assertEqual(content.css_first(".ujn-transfer-row a").attrs["href"], "../2024-2025-2/#ai")
        with self.assertRaises(ValueError):
            transfer.group_html("信息学院", link.replace(".cn", ".cn.example.org"), data)

    def test_original_markdown_tables_and_guide_stay_consistent(self):
        folder = ROOT / "docs" / transfer.FOLDER
        for year, path in transfer.HISTORY.items():
            text = (folder / (path + ".md")).read_text(encoding="utf-8")
            headings = re.findall("^### .+", text, re.M)
            rows = re.findall(
                rf'\| 专业或大类 \| {year - 1}级在校生人数 \| 拟接收计划人数 \|\n[ |:\-]+\n'
                r'\| [^|\n]+ \| (\d+) \| (\d+) \|', text,
            )
            self.assertEqual(len(headings), len(rows))
            self.assertGreaterEqual(len(rows), 68)
            for count, plan in rows:
                self.assertLessEqual(int(plan), int(count))

    def test_published_guide_has_a_real_link_for_every_historical_record(self):
        root = ROOT / "site" / transfer.FOLDER
        if not (root / "guide/index.html").exists():
            self.skipTest("请先构建站点")
        index = LexborHTMLParser((root / "guide/index.html").read_text(encoding="utf-8"))
        schools = index.css(".ujn-transfer-original")
        self.assertGreaterEqual(len(schools), 19)
        self.assertEqual(len(schools), len({item.attrs["href"] for item in schools}))
        self.assertIn("报名已结束", index.css_first(".ujn-transfer-round").text())
        rows = index.css(".ujn-transfer-row")
        self.assertGreaterEqual(len(rows), 71)
        for year, folder in transfer.HISTORY.items():
            history = LexborHTMLParser((root / folder / "index.html").read_text(encoding="utf-8"))
            records = transfer.read_plans(history, year)
            expected = {(name, "#" + anchor, count) for (_, name), (_, count, anchor) in records.items()}
            found = set()
            for row in rows:
                for link in row.css(f'a[href^="../{folder}/"]'):
                    title = row.css_first("strong").text()
                    label = link.text().split()
                    self.assertEqual(label[0], str(year))
                    found.add((title, link.attrs["href"].split("/")[-1], label[-2]))
            self.assertEqual(found, expected)
            self.assertEqual(len(records), len(history.css("[data-history-major]")))
            self.assertEqual(len(records), len(history.css("[data-history-link]")))
