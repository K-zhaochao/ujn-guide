"""站点链接体检：把构建产物里的链接逐个走一遍。

`mkdocs build --strict` 只校验 Markdown 源文件之间的链接，管不到这些：
- 页面里 HTML 注入的链接（导航、页脚、卡片、脚本生成的列表）；
- 锚点（`page/#section` 是否有对应目标，页面 id 是否唯一）；
- 图片、PDF 等静态资源是否存在。

用法::

    python scripts/site/check_links.py                  # 只查站内（默认，可进 CI）
    python scripts/site/check_links.py --external       # 额外探测外链（需要网络，慢）
    python scripts/site/check_links.py --limit 20       # 每类问题最多打印多少条

外链单独统计、默认不影响退出码：很多站点（QQ、政务网站）会拦爬虫，
把它们算成错误只会让检查失去意义。
"""

from __future__ import annotations

import argparse
import json
import posixpath
import re
import sys
import urllib.error
import urllib.request
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urldefrag, urljoin, urlparse

from mkdocs.utils import yaml_load

PROJECT_ROOT = Path(__file__).resolve().parents[2]
SITE = PROJECT_ROOT / "site"
SKIP_SCHEMES = ("mailto:", "tel:", "sms:", "data:", "javascript:", "blob:")


def srcset_urls(value: str):
    """读取候选图，忽略像素宽度和倍率。URL 本身可以带逗号，例如内联 data 图片。"""
    while value := value.lstrip(" \t\r\n\f,"):
        parts = value.split(maxsplit=1)
        url = parts[0]
        yield url.rstrip(",")
        if len(parts) == 1:
            return
        value = parts[1] if url.endswith(",") else parts[1].partition(",")[2]


class LinkCollector(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.links: list[tuple[str, str]] = []  # (标签, href/src)
        self.ids: set[str] = set()
        self.duplicate_ids: set[str] = set()
        self.named_anchors: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if element_id := values.get("id"):
            if element_id in self.ids:
                self.duplicate_ids.add(element_id)
            self.ids.add(element_id)
        # 旧式 <a name> 也能跳转，表单控件的 name 不参与锚点匹配。
        if tag == "a" and (anchor := values.get("name")):
            self.named_anchors.add(anchor)
        for attribute in ("href", "src", "data-pet-src"):
            value = values.get(attribute)
            if value:
                self.links.append((tag, value))
        if tag in ("img", "source") and (candidates := values.get("srcset")):
            self.links.extend((tag, url) for url in srcset_urls(candidates))
        for attribute in ("data-photos", "data-previews"):
            if album := values.get(attribute):
                self.links.extend((tag, url) for url in album.split("|") if url)


def page_url(path: Path, site: Path = SITE) -> str:
    """把 site/foo/index.html 还原成站点路径 /foo/。"""
    relative = path.relative_to(site).as_posix()
    if relative.endswith("index.html"):
        relative = relative[: -len("index.html")]
    return "/" + relative


def deployment_prefix() -> str:
    """用 MkDocs 自身的 !ENV 规则解析部署目录，根路径部署时返回空串。"""
    with (PROJECT_ROOT / "mkdocs.yml").open(encoding="utf-8") as config:
        site_url = yaml_load(config).get("site_url") or ""
    return unquote(urlparse(site_url).path).rstrip("/")


def resolve(target: str, base: str, site: Path = SITE, *, prefix: str | None = None) -> Path | None:
    """把链接解析到产物里的文件；返回 None 表示不需要检查（外链等）。"""
    if prefix is None:
        prefix = deployment_prefix()
    # 先按浏览器看到的页面地址解析相对路径，再将部署目录映射到本地产物。
    parsed = urlparse(urljoin(prefix + base, target))
    if parsed.scheme in ("http", "https") or parsed.netloc:
        return None
    path = posixpath.normpath(unquote(parsed.path))
    if prefix and path != prefix and not path.startswith(prefix + "/"):
        raise ValueError(f"站内链接超出部署目录 {prefix}/")
    candidate = site / path[len(prefix):].lstrip("/")
    if parsed.path.endswith("/") or candidate.is_dir():
        candidate = candidate / "index.html"
    return candidate


def check_internal(pages: dict[str, LinkCollector], site: Path = SITE) -> dict[str, list[str]]:
    problems: dict[str, list[str]] = defaultdict(list)
    prefix = deployment_prefix()
    # 校区地图由前端读取 finder.json 后按片段选中地点。仅接受本轮实际发布的编号。
    map_url = "/site-guide/map/"
    index = site / "site-guide/finder.json"
    locations = set()
    if map_url in pages and index.is_file():
        places = json.loads(index.read_text(encoding="utf-8"))
        locations = {point["id"] for place in places for point in place.get("points", [])}
    for url, collector in pages.items():
        for element_id in sorted(collector.duplicate_ids):
            problems["页面 id 重复"].append(f"{url}#{element_id}")
        for tag, raw in collector.links:
            target = raw.strip()
            if not target or target.startswith(SKIP_SCHEMES):
                if target.startswith("javascript:"):
                    problems["javascript: 伪链接"].append(f"{url} -> {target}")
                continue
            path, fragment = urldefrag(target)
            target_url = url
            if path:
                try:
                    resolved = resolve(path, url, site, prefix=prefix)
                except ValueError as error:
                    problems[str(error)].append(f"{url} -> {target}")
                    continue
                if resolved is None:
                    continue
                if not resolved.is_file():
                    problems["站内链接指向不存在的文件"].append(f"{url} -> {target}")
                    continue
                # PDF 的页码是阅读器参数，不是 HTML 锚点。文件仍须存在，页码从 1 开始。
                if resolved.suffix.lower() == ".pdf" and re.fullmatch(r"page=[1-9][0-9]*", fragment):
                    continue
                if fragment:
                    target_url = page_url(resolved, site)
            if fragment:
                other = pages.get(target_url)
                anchor = unquote(fragment)
                if other is None:
                    problems["锚点指向的页面不在扫描范围"].append(f"{url} -> {target}")
                elif target_url == map_url and anchor in locations:
                    continue
                elif anchor not in other.ids and anchor not in other.named_anchors:
                    problems["锚点不存在"].append(f"{url} -> {target}")
    return problems


def collect_pages(site: Path = SITE) -> tuple[dict[str, LinkCollector], set[str], int]:
    """读一遍产物，返回（页面 -> 链接/锚点, 外链集合, 链接总数）。"""
    pages: dict[str, LinkCollector] = {}
    externals: set[str] = set()
    total_links = 0
    for path in sorted(site.rglob("*.html")):
        collector = LinkCollector()
        collector.feed(path.read_text(encoding="utf-8", errors="ignore"))
        pages[page_url(path, site)] = collector
        total_links += len(collector.links)
        for _, raw in collector.links:
            if raw.startswith(("http://", "https://")):
                externals.add(raw)
    return pages, externals, total_links


def audit(site: Path = SITE) -> tuple[int, int, dict[str, list[str]]]:
    """站内体检：返回（页面数, 链接数, 问题）。"""
    pages, _, total_links = collect_pages(site)
    return len(pages), total_links, check_internal(pages, site)


def check_external(links: set[str], timeout: float = 8.0) -> dict[str, list[str]]:
    problems: dict[str, list[str]] = defaultdict(list)
    for link in sorted(links):
        request = urllib.request.Request(link, method="HEAD", headers={"User-Agent": "ujn-guide-link-check/1.0"})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                if response.status >= 400:
                    problems[f"外链返回 {response.status}"].append(link)
        except urllib.error.HTTPError as error:
            problems[f"外链返回 {error.code}"].append(link)
        except Exception as error:  # 超时、DNS、证书……统一记为「探测失败」
            problems[f"外链探测失败（{type(error).__name__}）"].append(link)
    return problems


def main() -> None:
    parser = argparse.ArgumentParser(description="站点链接体检")
    parser.add_argument("--site", type=Path, default=SITE, help="构建产物目录（默认 site/）")
    parser.add_argument("--external", action="store_true", help="额外探测外链（需要网络）")
    parser.add_argument("--limit", type=int, default=12, help="每类问题最多打印多少条")
    args = parser.parse_args()

    if not args.site.is_dir():
        print("[link-check] 先构建站点：npm run build", file=sys.stderr)
        raise SystemExit(1)

    pages, externals, total_links = collect_pages(args.site)
    print(f"[link-check] 扫描 {len(pages)} 个页面、{total_links} 个链接（外链 {len(externals)} 个）")
    problems = check_internal(pages, args.site)

    if args.external:
        problems.update(check_external(externals))

    if not problems:
        print("[link-check] 站内链接、锚点、静态资源全部正常")
        return

    for kind, items in sorted(problems.items(), key=lambda item: -len(item[1])):
        print(f"\n== {kind}：{len(items)} 处 ==")
        for item in items[: args.limit]:
            print(f"  - {item}")
        if len(items) > args.limit:
            print(f"  …… 另有 {len(items) - args.limit} 处")

    # 只有站内问题才影响退出码；外链探测失败是常态
    internal_failure = any(not kind.startswith("外链") for kind in problems)
    raise SystemExit(1 if internal_failure else 0)


if __name__ == "__main__":
    main()
