"""学校通讯录。抓取与站点构建分离，测试不联网。"""
import re
import unittest

from selectolax.lexbor import LexborHTMLParser

from scripts.site import sync_phones as sync


class PhoneBookTests(unittest.TestCase):
    def test_campus_prefix_rules_keep_leading_zero_and_full_numbers(self):
        cases = {"5718（西）": "0531-82765718（西）", "9126（东）": "0531-82769126（东）",
                 "6009": "0531-89736009", "0603": "0531-82970603", "67801707": "0531-67801707",
                 "60562": "校内 60562（外线请核实）", "5916-206": "0531-82765916（转 206）"}
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                self.assertEqual(sync.number(raw), [expected])
        self.assertEqual(sync.number("7440-7442"), ["0531-82767440", "0531-82767441", "0531-82767442"])
        for raw in ["", "13812345678", "607", "6666699", "98765", "1234-1232", "1080-1980",
                    "5999-6000", " 7055", "6600<br>"]:
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                sync.number(raw)

    def test_preserves_pairs_and_ignores_padding_and_duplicate_lines(self):
        snapshot = """
        <div id="vsb_content"><div class="org-column-title">中心<span>拨号说明</span></div>
          <div><table class="org-column-items-table">
            <tr><td>运维</td><td>5718（西） &nbsp;9126（东）</td><td>科室</td><td>6009</td><td></td></tr>
            <tr><td>科室</td><td>6009</td><td></td><td></td></tr>
          </table></div><div class="org-column-title">学院</div>
          <div><table class="org-column-items-table"><tr><td>7929</td></tr></table></div></div>"""
        groups = sync.parse(snapshot.encode())
        self.assertEqual(groups["中心"], ["    |运维西/东|0531-82765718（西）<br>0531-82769126（东）|",
                                          "    |科室|0531-89736009|"])
        self.assertEqual(groups["学院"], ["    |统一联系电话|0531-82767929|"])
        for text in ["", snapshot.replace("科室", ""), snapshot.replace("学院", "中心"),
                     snapshot.replace("科室", "外部[链接]"), snapshot.replace("7929", "79")]:
            with self.assertRaises(ValueError):
                sync.parse(text.encode())
        with self.assertRaises(ValueError):
            sync.render(groups)

    def test_published_numbers_and_urgent_contacts_are_unambiguous(self):
        rows = {}
        for f in sync.FILES:
            text = (sync.ROOT / f).read_text(encoding="utf-8")
            for section in text.split("\n## ")[1:]:
                pairs = re.findall(r"^    \|([^|]+)\|([^|]+)\|$", section, re.M)[2:]
                self.assertIn(f"展开 {len(pairs)} 条联系方式", section)
                self.assertTrue(pairs)
                for title, numbers in pairs:
                    for line in numbers.split("<br>"):
                        self.assertRegex(line, r"^(?:0531-[0-9]{8}(?:（(?:西|东|舜耕|转 \d{3})）)?|校内 6\d{4}（外线请核实）)$")
                    rows.setdefault(title, []).append(numbers)
        for title, number in [("校园110报警电话", "82767110"), ("舜耕校区校园110报警电话", "82769110"),
                              ("南院校园110报警电话", "89736711"), ("舜耕校区安全管理科", "82769182"),
                              ("主校区急诊电话", "82767129"), ("舜耕校区急诊电话", "82769291"),
                              ("后勤维修热线", "82769000")]:
            self.assertEqual(rows[title], ["0531-" + number])
        self.assertEqual(rows["校园网管理中心（网络运维）西/东"], ["0531-82765718（西）<br>0531-82769126（东）"])
        self.assertEqual(sum(map(len, rows.values())), 658)
        page = LexborHTMLParser((sync.ROOT / "index.md").read_bytes())
        hotlines = page.css("#urgent a[data-office]")
        self.assertEqual(len(hotlines), 5)
        for link in hotlines:
            number, = rows[link.attrs["data-office"]]
            self.assertEqual(link.attrs["href"], "tel:" + number.replace("-", ""))
            self.assertIn(number, link.text())
        support = LexborHTMLParser((sync.ROOT.parent / "tools/support.md").read_bytes())
        lines = support.css(".support-panel a[data-office]")
        self.assertEqual(len(lines), 3)
        self.assertFalse(support.css(".support-panel[hidden], .support-panel form"))
        for link in lines:
            numbers, = rows[link.attrs["data-office"]]
            number = link.text(strip=True)
            self.assertIn(number, numbers)
            self.assertEqual(link.attrs["href"], "tel:" + number.replace("-", ""))
            self.assertIn("校内 6" + number[-4:], link.parent.text())
        for link in support.css('.support-panel a[href^="http"]'):
            self.assertRegex(link.attrs["href"], r"^https://[a-z.]+\.ujn\.edu\.cn/")
            self.assertEqual(link.attrs["target"], "_blank")
            self.assertEqual(set(link.attrs["rel"].split()), {"noopener", "noreferrer"})
