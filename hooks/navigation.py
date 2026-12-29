"""生成路径导航和窄屏正文目录，避免即时导航时在标题下方插入内容。"""

from html import escape
import re
from urllib.parse import urljoin

from mkdocs.utils import get_relative_url
from selectolax.lexbor import LexborHTMLParser


def related_pages(page):
    """桌面只在有同类内容可切换时显示左栏。栏目、查询器和工具各有自己的导航。"""
    source = page.file.src_uri
    parent = getattr(page, "parent", None)
    if not parent or source.endswith("/index.md") or not source.startswith(("site-guide/", "green-book/", "rules/")):
        return None
    if source.startswith(("green-book/academic/curriculum", "green-book/scholarship/zongce-calculator",
                          "green-book/major-transfer/guide", "site-guide/main-campus/library.md")):
        return None

    # 舜耕的教学楼和食堂各自只有一页，把其余六个同校区地点放在同一层。
    shungeng = source.startswith("site-guide/shungeng-campus/")
    if shungeng:
        parent = next((section for section in page.ancestors
                       if any(child.is_page and child.file.src_uri == "site-guide/shungeng-campus/index.md"
                              for child in section.children)), parent)
    if not parent.parent:
        return None
    title = re.sub(r"^[^\w\s]+\s*", "", parent.title)
    items = []
    for child in parent.children:
        # 分组只链接已有的总览，不把所有学院再次铺在学业管理里。
        targets = child.children if child.is_section else [child]
        for target in targets if shungeng else targets[:1]:
            if not target.is_page or target.is_index:
                continue
            full = re.sub(r"^[^\w\s]+\s*", "", target.title)
            label = full.removeprefix(title + " · ")
            label = re.sub(r"^(第\d+教学楼)（.*）$", r"\1", label)
            items.append(dict(url=target.url, name=label, full=full, current=target == page))
    if len(items) < 2 or not any(item["current"] for item in items):
        return None
    return dict(title=title, links=items)


def on_page_context(context, *, page, **kwargs):
    """在正文处理完毕后读取真实锚点。折叠目录不影响全文检索或桌面侧栏。"""
    source = page.file.src_uri
    context["related"] = related_pages(page)
    # 主题会跟踪被隐藏的目录，在滚动时用章节锚点覆盖门牌、日期等交互状态。
    # 对明确关闭目录的页面，不再向模板提供目录，正文里的原始锚点仍可访问。
    if "toc" in (page.meta.get("hide") or []):
        page.toc = []
        return context
    html = page.content or ""
    if (source in {"index.md", "green-book/scholarship/zongce-calculator.md"}
            or source.startswith(("tools/", "pets/"))
            or "</h1>" not in html or "ujn-mobile-toc" in html):
        return context
    tree = LexborHTMLParser(html)
    if tree.css_first("[data-arrival-progress], .ujn-card-links, [data-room-plan]"):
        return context
    links = []
    # 弹窗、表单模板里的标题不属于正文。只在解析副本中排除，不改变原文或导出控件。
    for panel in tree.css("dialog, template"):
        panel.decompose()
    for heading in tree.css("h2[id], h3[id]"):
        for mark in heading.css(".headerlink"):
            mark.decompose()
        title = " ".join(heading.text().split())
        anchor = heading.attrs["id"]
        if not title or not anchor:
            continue
        level = ' class="ujn-mobile-toc__sub"' if heading.tag == "h3" else ""
        links.append(f'<li{level}><a href="#{escape(anchor)}">{escape(title)}</a></li>')
    if len(links) >= 2:
        menu = ('<details class="ujn-mobile-toc" data-pagefind-ignore>'
                f'<summary>本页目录 · {len(links)} 节</summary><ul>{"".join(links)}</ul></details>')
        # 只插入新目录，不重新序列化公式、SVG、图片及代码示例。
        page.content = html.replace("</h1>", "</h1>" + menu, 1)
    return context


def _table_headers(html):
    """仅识别三张附件的完整表头，保留其他表格和原始数据行。"""
    # Markdown 只支持单层表头。推免附件的第一行实际是一类、二类的子表头。
    html = re.sub(
        r"<table>\s*<thead>\s*<tr>\s*<th>序号</th>\s*<th>类别</th>\s*<th>细分项</th>\s*"
        r"<th>附加分值标准（分）</th>\s*<th></th>\s*</tr>\s*</thead>\s*<tbody>\s*"
        r"<tr>(?:\s*<td></td>){3}\s*<td>一类</td>\s*<td>二类</td>\s*</tr>",
        '<table data-recommendation><thead><tr><th scope="col" rowspan="2">序号</th>'
        '<th scope="col" rowspan="2">类别</th><th scope="col" rowspan="2">细分项</th>'
        '<th scope="colgroup" colspan="2">附加分值标准（分）</th></tr>'
        '<tr><th scope="col">一类</th><th scope="col">二类</th></tr></thead><tbody>',
        html,
    )
    # 纸质表格的留白是填写处，不是没有名字的列。保留空格供打印填写。
    for fields in (("姓名", "性别", "学号"), ("动火动气单位", "动火动气地点")):
        pattern = r"<table>\s*<thead>\s*<tr>" + "".join(
            rf"\s*<th>{name}</th>\s*<th></th>" for name in fields) + r"\s*</tr>"
        header = "".join(f'<th>{name}</th><td aria-label="{name}填写处"></td>' for name in fields)
        html = re.sub(pattern, f'<table data-paper-form><thead><tr>{header}</tr>', html)
    return html


def on_page_content(html, *, page, **kwargs):
    page.meta.pop("ujn_parent", None)
    if "<th></th>" in html:
        html = _table_headers(html)
    # 制度附件使用 :arrow_left:。离线阅读时也能看到返回箭头，保留原来的 alt、标题和链接。
    if 'title=":arrow_left:"' in html:
        icon = get_relative_url("assets/images/back-to-list.svg", page.url)
        html = re.sub(r'src="https://cdn\.jsdelivr\.net/gh/jdecked/twemoji@[\d.]+/assets/svg/2b05\.svg"',
                      f'src="{icon}"', html)
    if "返回" not in html:
        return html
    tree = LexborHTMLParser(html)
    items = list(tree.body.iter())[:3]
    for index, item in enumerate(items[:2]):
        if item.tag != "p":
            continue
        links = item.css("a[href]")
        if len(links) != 1 or item.text(strip=True) != links[0].text(strip=True):
            continue
        link = links[0]
        title = link.text(strip=True).removeprefix("← ").strip()
        if not title.startswith("返回") or not link.attrs["href"].startswith(("../", "./")):
            continue
        path = urljoin(page.url, link.attrs["href"])
        label = title.removeprefix("返回") or "规定解读"
        page.meta["ujn_parent"] = (label, path)
        if index + 1 < len(items) and items[index + 1].tag == "hr":
            items[index + 1].decompose()
        item.decompose()
        return tree.body.inner_html
    return html


# 只在标题等明确的装饰位包裹图案。保留原文字节、编号、警示标记、正文、目录链接和锚点。
_DECORATION = re.compile(
    r'(?P<start><(?:h[1-4]|summary)(?: [^>]*)?>|<span class="md-ellipsis">|'
    r'<li(?: class="ujn-mobile-toc__sub")?><a href="#[^"]*">|'
    r'<time datetime="\d{4}-\d\d-\d\d">[^<]+</time>(?:<div><p>|<a href="[^"]+">|<span>))'
    r'(?P<space>\s*)'
    r'(?P<icon>(?:[\U0001f300-\U0001faff✏✍✨⚖⚽⏰❓➕⏸☀☎]\ufe0f?\u200d?)+)(?=[ \t]+\S)'
)


_ALBUM = re.compile(r'(?:<p><a class="glightbox" [^>]*><img [^>]+></a></p>\s*)+')


def _album(match):
    # 只给连续的相片分组，保留完整的原图链接、说明顺序和灯箱属性。
    first = True

    def defer_image(image):
        nonlocal first
        tag = image[0]
        if not first and 'loading=' not in tag:
            tag = tag.replace('<img ', '<img loading="lazy" decoding="async" ', 1)
        first = False
        return tag

    pictures = re.sub(r'<img [^>]+>', defer_image, match[0])
    return f'<div class="pet-photos">{pictures}</div>'


def on_post_page(output, *, page=None, **kwargs):
    """静态页面和即时换页共用相同的标题排版。标题在生成锚点和搜索元数据后处理。"""
    if page is not None and page.file.src_uri.startswith("pets/cats/"):
        output = _ALBUM.sub(_album, output)
    return _DECORATION.sub(r'\g<start>\g<space><span class="ujn-ornament" aria-hidden="true">\g<icon></span>', output)
