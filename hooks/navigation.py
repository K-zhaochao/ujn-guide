"""把正文开头独立的旧返回链接合并到模板的路径导航，不改动正文里的链接。"""

from urllib.parse import urljoin

from selectolax.lexbor import LexborHTMLParser


def on_page_content(html, *, page, **kwargs):
    page.meta.pop("ujn_parent", None)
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
