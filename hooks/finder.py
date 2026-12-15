"""从发布页提取通讯录和地点。只用实际生成的链接与锚点，兼容增量构建。"""

import json
import re
from pathlib import Path

from selectolax.lexbor import LexborHTMLParser


def article(root, path):
    # 入口只引用站内的下级目录，禁止从构建目录之外读取文件。
    if not re.fullmatch(r"(?:[a-z0-9-]+/)+", path):
        raise ValueError(f"无法识别的导航路径 {path}")
    html = (root / path / "index.html").read_text(encoding="utf-8")
    page = LexborHTMLParser(html).css_first(".ujn-page")
    if page is None:
        raise ValueError(f"找不到 {path} 的正文")
    return page


def contacts(page, path):
    groups = []
    for heading in page.css("h2[id]"):
        table = heading.next
        while table is not None and table.tag == "-text":
            table = table.next
        if table is None or table.tag != "details":
            continue
        rows = []
        for row in table.css("tbody tr"):
            office, numbers = row.css("td")
            # 部分原表将多项业务和多条号码合列，不能推断一一对应关系。
            rows.append([office.text(strip=True), numbers.text(separator="\n", strip=True).splitlines()])
        if rows:
            name = re.sub(r"^[一二三四五六七八九十]+、", "", heading.text(strip=True))
            groups.append({"name": name, "url": path + "#" + heading.attrs["id"], "rows": rows})
    if not groups or sum(len(g["rows"]) for g in groups) != len(page.css("tbody tr")):
        raise ValueError(f"通讯录 {path} 存在未收录的表格")
    return groups


def places(root, campus):
    page = article(root, campus)
    name = page.css_first("h1").text(strip=True).split()[-1]
    result = []
    for link in page.css(".ujn-place-list a[href]"):
        path = campus + link.attrs["href"]
        title = link.css_first("strong").text(strip=True)
        note = link.css_first("small")
        sections = []
        for heading in article(root, path).css("h2[id]:not([data-finder-ignore])"):
            label = heading.text(strip=True)
            if label == title:
                continue
            sections.append([label, heading.attrs["id"]])
        result.append({"campus": name, "url": path, "name": title,
                       "note": note.text(strip=True) if note else "", "sections": sections})
    if not result:
        raise ValueError(f"{campus} 没有可供查找的地点")
    return result


def on_post_build(config, **kwargs):
    for directory in ("phone-book", "site-guide"):
        root = Path(config["site_dir"]) / directory
        index = LexborHTMLParser((root / "index.html").read_text(encoding="utf-8"))
        records = []
        for link in index.css("[data-finder-browse] a[href]"):
            path = link.attrs["href"]
            if directory == "phone-book":
                records.extend(contacts(article(root, path), path))
            else:
                records.extend(places(root, path))
        if not records:
            raise ValueError(f"{directory} 没有可供查找的入口")
        (root / "finder.json").write_text(
            json.dumps(records, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
        )
