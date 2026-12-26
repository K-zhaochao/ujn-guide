"""从站内原始汇总生成社团检索，保留同一名称下的所有校区和分类。"""

import hashlib
import json
from pathlib import Path
import re

from selectolax.lexbor import LexborHTMLParser


ARCHIVE = "clubs/appendix/济南大学学生社团及校级组织汇总"
CAMPUSES = ("中心校区", "舜耕校区")


def key(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]


def entries(body):
    """只接受原文明确写出的分类和校区，结构变化时提示维护者核实。"""
    group = campus = None
    for node in body.iter():
        if node.tag == "h2":
            group = campus = None
            if node.text(strip=True).endswith("校级学生组织（全部位于中心校区）"):
                group, campus = "校级学生组织", "中心校区"
        elif node.tag == "h3":
            match = re.fullmatch(r"（[一二三四五六七八九十]+）(.+类)", node.text(strip=True))
            group, campus = match[1] if match else None, None
        elif node.tag == "h4":
            campus = node.text(strip=True)
        elif node.tag == "ol":
            if not group or campus not in CAMPUSES:
                raise ValueError(f"社团汇总缺少明确分类或校区 {group} {campus}")
            for row in node.css("li"):
                name = row.text(strip=True)
                if not name.startswith("济南大学") or len(name) <= 4:
                    raise ValueError(f"无法识别社团汇总中的名称 {name}")
                yield row, name, group, campus


def on_page_content(html, *, page, **kwargs):
    if page.file.src_uri != ARCHIVE + ".md":
        return html
    body = LexborHTMLParser(html).body
    page_ids = getattr(page, "present_anchor_ids", None)
    for row, name, group, campus in entries(body):
        # 保留已有锚点。换序、增删其他条目或同名社团新开分会不影响原链接。
        if not row.attrs.get("id"):
            row.attrs["id"] = "entry-" + key("\n".join([name, group, campus]))
        if page_ids is not None:
            page_ids.add(row.attrs["id"])
    return body.inner_html


def directory(body):
    groups, anchors = {}, set()
    for row, name, group, campus in entries(body):
        anchor = row.attrs.get("id")
        if not anchor or anchor in anchors:
            raise ValueError(f"社团汇总存在缺失或重复的定位标记 {name} {group} {campus}")
        anchors.add(anchor)
        item = groups.setdefault(name, {"id": "club-" + key(name), "name": name, "entries": []})
        item["entries"].append({"group": group, "campus": campus, "anchor": anchor})
    if not groups or len(anchors) != len(body.css("ol li")):
        raise ValueError("社团汇总有未收录的条目")
    if len({item["id"] for item in groups.values()}) != len(groups):
        raise ValueError("社团名称定位标记不唯一")
    return list(groups.values())


def on_post_build(config, **kwargs):
    root = Path(config["site_dir"])
    source = (root / ARCHIVE / "index.html").read_text(encoding="utf-8")
    records = directory(LexborHTMLParser(source).css_first(".ujn-page"))
    (root / "clubs/finder.json").write_text(
        json.dumps(records, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
