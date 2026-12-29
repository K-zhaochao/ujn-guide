"""为公开指南生成稳定标识、Git 更新日期及统计服务使用的页面清单。"""

from hashlib import sha256
from html import escape
import json
import os
from pathlib import Path
import re
import subprocess

from selectolax.lexbor import LexborHTMLParser


ROOT = Path(__file__).resolve().parents[1]
HUBS = {"index.md": "home", "site-guide/index.md": "places"}


def revisions():
    """一次读取整个文档树。浅克隆会把截断点误作最近修改，宁可不显示日期。"""
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=ROOT, stderr=subprocess.DEVNULL,
                                       encoding="utf-8", errors="replace")

    try:
        if git("rev-parse", "--is-shallow-repository").strip() != "false":
            return {}
        log = git("log", "--format=:%cs", "--name-only", "--no-renames", "-z", "--", "docs")
    except (OSError, subprocess.CalledProcessError):
        return {}
    dates = {}
    day = None
    for item in log.split("\0"):
        item = item.lstrip("\n")
        if item.startswith(":"):
            day = item[1:]
        elif day and item.startswith("docs/") and item.endswith(".md"):
            dates.setdefault(item[5:], day)
    return dates


def on_config(config, **kwargs):
    settings = json.loads((ROOT / "workers/readership/config.json").read_text(encoding="utf-8"))
    endpoint = os.getenv("UJN_READERSHIP_URL", settings["endpoint"]).rstrip("/")
    if endpoint and not re.fullmatch(r"https://[a-z0-9-]+(?:\.[a-z0-9-]+)+", endpoint):
        raise ValueError("阅读统计只接受 HTTPS 服务域名，不能包含路径、参数或密钥")
    config.extra["readership"] = {"site": settings["site"], "endpoint": endpoint,
                                  "dates": revisions(), "pages": {}}
    return config


def article_kind(src):
    # 只接入公开内容。个人课表、查分工具、资料库、通讯录、地图状态等不在清单内。
    if src.endswith("/index.md") or src == "green-book/scholarship/zongce-calculator.md":
        return None
    if src.startswith(("green-book/", "rules/", "clubs/", "campus-life/",
                       "site-guide/main-campus/", "site-guide/shungeng-campus/")):
        return "guide"
    return None


def article_title(html):
    tree = LexborHTMLParser(html)
    heading = tree.css_first("body > h1")
    if not heading or "ujn-visually-hidden" in (heading.attrs.get("class") or ""):
        return ""
    for node in heading.css(".headerlink"):
        node.decompose()
    return re.sub(r"^[^\w《【（]+\s+", "", " ".join(heading.text().split()))


def on_page_context(context, *, page, config, **kwargs):
    state = config.extra["readership"]
    src = page.file.src_uri
    if src in HUBS:
        context["reading_id"] = HUBS[src]
        return context
    kind = article_kind(src)
    if not kind or not page.url or "</h1>" not in page.content:
        return context
    title = article_title(page.content)
    if not title:
        return context

    # 固定标识只从公开地址计算，访问参数、标题和更新时间均不参与计数键。
    key = sha256(page.url.encode()).hexdigest()[:20]
    context["reading_id"] = key
    state["pages"][key] = {"kind": kind, "title": title, "path": page.url}
    date = state["dates"].get(src)
    if not date and not state["endpoint"]:
        return context
    stamp = ""
    if date:
        stamp = (f'<time datetime="{escape(date)}" title="指南正文最近一次提交">'
                 '<svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-calendar"/></svg>'
                 f'{escape(date.replace("-", "."))} 更新</time>')
    meta = ('<div class="ujn-reading-meta" data-pagefind-ignore>'
            f'<span data-reading-count></span>{stamp}</div>')
    page.content = page.content.replace("</h1>", "</h1>" + meta, 1)
    return context


def on_post_build(config, **kwargs):
    root = Path(config["site_dir"])
    pages = config.extra["readership"]["pages"]
    # 地点目录下还有校园卡、借阅答疑等指南。以地图索引为准，避免把它们列为实体地点。
    finder = json.loads((root / "site-guide/finder.json").read_text(encoding="utf-8"))
    campuses = {"site-guide/" + place["url"]: place["campus"] for place in finder if place.get("points")}
    for item in pages.values():
        campus = campuses.get(item["path"])
        if campus:
            item["kind"] = "place"
            if campus not in item["title"]:
                item["title"] = campus + " · " + item["title"]
    (root / "readership.json").write_text(
        json.dumps(pages, ensure_ascii=False, sort_keys=True, separators=(",", ":")), encoding="utf-8")
