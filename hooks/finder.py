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


def add_map_points(pages, maps):
    """原图坐标 → 相对位置。用真实标题解析锚点，改名或移除地点时在构建期报错。"""
    by_path = {page["url"]: page for page in pages}
    ids = set()
    for campus, data in maps.items():
        width, height = data["width"], data["height"]
        for category, points in data["points"].items():
            for code, label, x, y, slug, *heading in points:
                key = f"{campus}-{code}"
                path = f"{campus}-campus/{slug}/"
                page = by_path.get(path)
                if (not page or not re.fullmatch("[a-z0-9]+(?:-[a-z0-9]+)*", code)
                        or not label.strip() or key in ids):
                    raise ValueError(f"校园地图的标识或目标无效 {key} → {path}")
                ids.add(key)
                if not (0 < x < width and 0 < y < height):
                    raise ValueError(f"校园地图的标记超出边界 {key}")
                anchors = [anchor for name, anchor in page["sections"] if heading == [name]]
                if heading and len(anchors) != 1:
                    raise ValueError(f"校园地图找不到唯一的地点小节 {path} {heading}")
                point = {"id": key, "name": label, "group": category,
                         "x": round(x / width, 5), "y": round(y / height, 5)}
                if anchors:
                    point["section"] = anchors[0]
                page.setdefault("points", []).append(point)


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
        if directory == "site-guide":
            data = Path(__file__).with_name("campus-points.json").read_text(encoding="utf-8")
            add_map_points(records, json.loads(data))
        (root / "finder.json").write_text(
            json.dumps(records, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
        )
