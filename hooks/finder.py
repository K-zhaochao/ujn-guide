"""从发布页提取通讯录和地点。只用实际生成的链接与锚点，兼容增量构建。"""

from collections import Counter
from html import escape
from itertools import zip_longest
import hashlib
import json
import re
import subprocess
from pathlib import Path
from urllib.parse import urljoin

from selectolax.lexbor import LexborHTMLParser

ROOT = Path(__file__).resolve().parents[1]


def on_page_content(html, *, page, **kwargs):
    """用单位与科室名定位具体窗口。号码更新或原表换序后，链接依然指向原科室。"""
    if not page.file.src_uri.startswith("phone-book/") or "<table" not in html:
        return html
    body = LexborHTMLParser(html).body
    rows = []
    heading = ""
    for item in body.css("h2, details tbody tr"):
        if item.tag == "h2":
            heading = re.sub(r"^[一二三四五六七八九十]+、", "", item.text(strip=True))
            continue
        title = item.css_first("td").text(strip=True)
        key = (heading + "\n" + title).encode("utf-8")
        rows.append((item, "office-" + hashlib.sha256(key).hexdigest()[:12]))
    counts = Counter(anchor for _, anchor in rows)
    page_ids = getattr(page, "present_anchor_ids", None)
    for row, anchor in rows:
        if counts[anchor] == 1:
            row.attrs["id"] = anchor
            if page_ids is not None:
                page_ids.add(anchor)
    return body.inner_html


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
            entry = [office.text(strip=True), numbers.text(separator="\n", strip=True).splitlines()]
            if row.attrs.get("id"):
                entry.append(row.attrs["id"])
            rows.append(entry)
        if rows:
            name = re.sub(r"^[一二三四五六七八九十]+、", "", heading.text(strip=True))
            groups.append({"name": name, "url": path + "#" + heading.attrs["id"], "rows": rows})
    if not groups or sum(len(g["rows"]) for g in groups) != len(page.css("tbody tr")):
        raise ValueError(f"通讯录 {path} 存在未收录的表格")
    return groups


def shelves(page):
    """按页面上真实存在的房间和分类号建立找书索引，避免站内搜索与楼层表分叉。"""
    result = []
    ids = set()
    prefixes = set()
    for row in page.css("article[data-shelf]"):
        number = row.attrs["data-shelf"]
        heading = row.css_first("h2[id]")
        if (not re.fullmatch(r"[2-8]\d\d", number) or number in ids or not heading
                or heading.attrs["id"] != f"shelf-{number}" or not heading.text().startswith(number[0] + " 楼")
                or number + " 室" not in heading.text()):
            raise ValueError(f"阅览室楼层、门牌或锚点有误 {number}")
        ids.add(number)
        codes = row.attrs["data-codes"].split()
        for code in codes:
            if not re.fullmatch(r"(?:[A-Z]|I[0-7]|T[A-Z])", code) or code in prefixes:
                raise ValueError(f"无效或重复的馆藏分类号 {code}")
            prefixes.add(code)
        result.append(dict(number=number, label=heading.text(strip=True), codes=codes,
                           words=row.attrs["data-words"].split(), title=row.css_first("p").text(strip=True)))
    if not result or not prefixes:
        raise ValueError("找书页面没有可以检索的房间或分类号")
    return result


def covers(page, path, sections):
    """地点首页只取正文实拍。小节没有照片时留空，避免把其他校门或公寓错配过来。"""
    photos = {}
    section = ""
    for node in page.css("h2[id], a.glightbox img[src]"):
        if node.tag == "h2":
            section = node.attrs["id"]
            continue
        if section and sections and section not in sections:
            continue
        src = urljoin("site-guide/" + path, node.attrs["src"])
        match = re.fullmatch(r"assets/place-previews/([a-f0-9]{32})\.webp", src)
        if not match:
            continue
        if section in sections and (section not in photos or "data-finder-cover" in node.attrs):
            photos[section] = match[1]
        if "" not in photos or (not section and "data-finder-cover" in node.attrs):
            photos[""] = match[1]
    return photos


def thumbnails(root, records):
    selected = sorted({code for row in records for code in row.get("photos", {}).values()})
    if not selected:
        return
    # 正文预览图有内容指纹，按需生成地点列表用的小图。离线包只包含这一种小图。
    subprocess.run(["node", "scripts/images/finder-thumbnails.mjs", str(root.resolve())], cwd=ROOT,
                   input=json.dumps(selected), encoding="utf-8", check=True)


def places(root, campus):
    page = article(root, campus)
    # 标题装饰可独立包装，不能把图标黏在校区名称上影响分校筛选。
    name = page.css_first("h1").text(separator=" ", strip=True).split()[-1]
    result = []
    for link in page.css(".ujn-place-list a[href]"):
        path = campus + link.attrs["href"]
        title = link.css_first("strong").text(strip=True)
        note = link.css_first("small")
        sections = []
        target = article(root, path)
        for heading in target.css("h2[id]:not([data-finder-ignore])"):
            label = heading.text(strip=True)
            if label == title:
                continue
            sections.append([label, heading.attrs["id"]])
        record = {"campus": name, "url": path, "name": title,
                  "note": note.text(strip=True) if note else "", "sections": sections}
        photos = covers(target, path, {anchor for _, anchor in sections})
        if photos:
            record["photos"] = photos
        result.append(record)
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


def place_thumbnail(point, photo):
    if photo:
        return (f'<span><img loading="lazy" decoding="async" width="176" height="132" alt="" '
                f'src="../assets/place-thumbs/{photo}.webp"></span>')
    # 没有实拍的地点使用校区图，按与定位页相同的归一化坐标居中。
    campus = point["id"].partition("-")[0]
    return (f'<span class="place-inset"><img loading="lazy" decoding="async" alt="" '
            f'src="../assets/images/map-{escape(campus)}.svg" '
            f'style="transform:translate(-{point["x"]:.3%},-{point["y"]:.3%})"></span>')


def place_directory(pages):
    """用校验过的地图点直接生成总览。每类按校区交替，首屏就能看到两个校区。"""
    groups = {}
    for page in pages:
        campus = page["campus"]
        for point in page.get("points", []):
            group = groups.setdefault(point["group"], {})
            anchor = point.get("section", "")
            href = page["url"] + ("#" + anchor if anchor else "")
            title = escape(point["name"])
            photo = page.get("photos", {}).get(anchor)
            image = place_thumbnail(point, photo)
            group.setdefault(campus, []).append(
                f'<li><a class="place-open" href="{escape(href)}">{image}'
                f'<strong>{title}</strong><small>{escape(campus)}</small></a>'
                f'<a class="place-locate" href="map/#{escape(point["id"])}" aria-label="地图 · 查看{escape(campus)}{title}">'
                '<svg aria-hidden="true"><use xlink:href="#ujn-i-place"/></svg>地图</a></li>'
            )
    parts = []
    for name, campuses in groups.items():
        cards = [card for batch in zip_longest(*campuses.values()) for card in batch if card]
        parts.append(f'<section><h2>{escape(name)}<small>{len(cards)} 处</small></h2>'
                     f'<ul>{"".join(cards)}</ul></section>')
    return "".join(parts)


def write_place_directory(root, records):
    # 增量构建会复用上次的页面。只替换指定容器内部，既不追加副本，也不改写正文和脚本。
    path = root / "index.html"
    html = path.read_text(encoding="utf-8")
    updated, count = re.subn(r"(<div data-place-directory\b[^>]*>).*?(</div>)",
                             lambda m: m[1] + place_directory(records) + m[2], html, flags=re.S)
    if count != 1:
        raise ValueError("地点通首页须有唯一的地点总览容器")
    if updated != html:
        path.write_text(updated, encoding="utf-8")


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
            thumbnails(root.parent, records)
            write_place_directory(root, records)
            guide = "main-campus/library-shelves/"
            (root / guide / "rooms.json").write_text(
                json.dumps(shelves(article(root, guide)), separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
            )
        (root / "finder.json").write_text(
            json.dumps(records, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
        )
