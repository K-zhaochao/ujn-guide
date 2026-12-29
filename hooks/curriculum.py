"""学院页保留原件入口，附上核对过的摘要，按发布页生成专业查询索引。"""

from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re
from urllib.parse import unquote, urljoin, urlsplit

from mkdocs.structure.toc import AnchorLink
from selectolax.lexbor import LexborHTMLParser

DIRECTORY = "green-book/academic/curriculum/"
ATTACHMENTS = "green-book/academic/appendix/培养方案/"
FACTS = Path(__file__).with_suffix(".json")
FIELDS = ("code", "length", "degree", "credits")


def source(page, files, href):
    url = urlsplit(urljoin(page.url, href))
    path = unquote(url.path).lstrip("/")
    if (url.scheme or url.netloc or not path.startswith(ATTACHMENTS)
            or url.query or (url.fragment and not re.fullmatch(r"page=[1-9]\d*", url.fragment))):
        raise ValueError(f"培养方案原件地址异常 {href}")
    entry = files.get_file_from_path(path)
    if not entry or not entry.abs_src_path:
        raise ValueError(f"找不到培养方案原件 {path}")
    return Path(entry.abs_src_path)


def size_text(size):
    if size < 1024 * 1024:
        return f"{max(1, round(size / 1024))} KB"
    return f"{size / (1024 * 1024):.1f} MB"


def verified(record, sources):
    """原件更新时，保留稳定锚点和下载入口，暂时隐藏上个版本的摘录。"""
    digest = sha256()
    for file in sources:
        with file.open("rb") as stream:
            for block in iter(lambda: stream.read(256 * 1024), b""):
                digest.update(block)
    if record.get("sha256") == digest.hexdigest():
        return record
    return {k: record[k] for k in ("id", "collection") if k in record}


def file_link(name, file, href):
    fragment = urlsplit(href).fragment
    doc = file.suffix.lower() == ".docx"
    action = "下载 DOCX" if doc else "查看 PDF"
    if fragment:
        action += f" 第 {fragment[5:]} 页"
    attrs = 'download' if doc else 'target="_blank" rel="noopener"'
    size = size_text(file.stat().st_size)
    return (f'<a href="{escape(href)}" {attrs} aria-label="{escape(action)} {size} · {escape(name)}">'
            f'{escape(action)} <span>{size}</span></a>')


def card(name, record, links, anchor):
    facts = "".join(f'<span data-field="{key}">{escape(record[key])}</span>'
                    for key in FIELDS if record.get(key))
    edition = escape(record.get("edition", ""))
    courses = escape(record.get("courses", ""))
    summary = (f'<details class="ujn-program-courses"><summary>专业核心课程</summary><p>{courses}</p></details>'
               if courses else "")
    if not record.get("sha256"):
        summary = '<p class="ujn-program-pending">摘要待核对，请查看原件。</p>'
    return (
        f'<article data-program="{"collection" if record.get("collection") else "major"}">'
        f'<h2 id="{escape(anchor)}">{escape(name)}</h2>'
        + (f'<span class="ujn-program-edition">{edition}</span>' if edition else "")
        + (f'<div class="ujn-program-facts">{facts}</div>' if facts else "")
        + summary + f'<div class="ujn-program-files" data-pagefind-ignore>{links}</div></article>'
    )


def on_page_content(html, *, page, files, **kwargs):
    if not page.file.src_uri.startswith(DIRECTORY):
        return html
    tree = LexborHTMLParser(html)
    heading = tree.css_first("h1")
    if heading and heading.text(strip=True).endswith(" · 培养方案"):
        school = heading.text(strip=True).removesuffix(" · 培养方案").split()[-1]
        heading.inner_html = escape(school) + '<span class="ujn-program-label"> · 培养方案</span>'
    facts = json.loads(FACTS.read_text(encoding="utf-8"))
    table = tree.css_first("table")
    rows = []
    if table is not None:
        for row in table.css("tbody tr"):
            title, downloads = row.css("td")
            name = title.text(strip=True)
            hrefs = [link.attrs["href"] for link in downloads.css("a[href]")]
            sources = [source(page, files, href) for href in hrefs]
            if not sources or any(file.suffix.lower() not in (".pdf", ".docx") for file in sources):
                raise ValueError(f"请核对 {name} 的文件格式")
            fragment = urlsplit(hrefs[0]).fragment
            key = sources[0].name + ("#" + fragment if fragment else "")
            record = verified(facts.get(key, {}), sources)
            anchor = "major-" + record.get("id", sha256(key.encode()).hexdigest()[:12])
            links = "".join(file_link(name, file, href) for file, href in zip(sources, hrefs))
            rows.append((name, record, links, anchor))
        # Markdown 表格没有目录项。在原有一级标题下补齐专业入口，桌面和移动端共用。
        if page.toc.items:
            page.toc.items[0].children = [AnchorLink(escape(name), anchor, 2) for name, _, _, anchor in rows]
        target = table
    else:
        # 旅游管理只有扫描件。保留原 h2 的书签和页面中的灯箱，按页序核对所有图片。
        target = tree.css_first("h2[id]")
        sources = [source(page, files, img.attrs["src"]) for img in tree.css("img[src]")]
        if not sources or target is None or not tree.css_first("#original"):
            raise ValueError(f"找不到专业表格或原图 {page.url}")
        record = verified(facts.get(sources[0].parent.name + "/", {}), sources)
        total = size_text(sum(file.stat().st_size for file in sources))
        links = f'<a href="#original">查看 {len(sources)} 页原图 <span>{total}</span></a>'
        rows.append((target.text(strip=True), record, links, target.attrs["id"]))

    content = "".join(card(*r) for r in rows)
    result = LexborHTMLParser(
        '<div class="ujn-programs"><p class="ujn-program-note" data-pagefind-ignore>'
        '学分摘自附件的课程学分合计或最低毕业学分。具体要求以本人入学年级的方案和学院通知为准。</p>'
        + content + '</div>'
    )
    target.replace_with(result.css_first(".ujn-programs"))
    return tree.body.inner_html


def on_post_build(config, **kwargs):
    root = Path(config["site_dir"]) / DIRECTORY
    index = LexborHTMLParser((root / "index.html").read_text(encoding="utf-8"))
    programs = []
    urls = set()
    for link in index.css("[data-program-browse] a[href]"):
        path = link.attrs["href"]
        if not re.fullmatch(r"[a-z0-9-]+/", path):
            raise ValueError(f"无法识别的学院路径 {path}")
        school = link.css_first("strong").text(strip=True)
        page = LexborHTMLParser((root / path / "index.html").read_text(encoding="utf-8"))
        cards = page.css("[data-program]")
        if not cards:
            raise ValueError(f"{school} 未收录培养方案")
        for item in cards:
            heading = item.css_first("h2[id]")
            url = path + "#" + heading.attrs["id"]
            if url in urls:
                raise ValueError(f"重复的培养方案地址 {url}")
            urls.add(url)
            record = {"school": school, "name": heading.text(strip=True), "url": url}
            if item.attrs["data-program"] == "collection":
                record["collection"] = True
            for field in item.css("[data-field]"):
                record[field.attrs["data-field"]] = field.text(strip=True)
            for field, selector in (("courses", ".ujn-program-courses p"), ("edition", ".ujn-program-edition")):
                node = item.css_first(selector)
                if node:
                    record[field] = node.text(strip=True)
            links = item.css(".ujn-program-files a[href]")
            record["files"] = [a.text(separator=" ", strip=True) for a in links]
            # 与学院页共用已核对的附件和页码，保留扫描件在本页的 #original 入口。
            record["fileUrls"] = [a.attrs["href"] for a in links]
            programs.append(record)
    if not programs:
        raise ValueError("培养方案入口为空")
    (root / "programs.json").write_text(
        json.dumps(programs, separators=(",", ":"), ensure_ascii=False), encoding="utf-8"
    )
