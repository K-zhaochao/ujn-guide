"""从构建时已有的更新记录提取首页摘要，不在浏览器里额外请求整页。"""

from html import escape

from selectolax.lexbor import LexborHTMLParser

MARKER = "<!-- home-updates -->"


def recent_updates(source: str) -> str:
    rows = []
    for item in LexborHTMLParser(source).css("[data-change-item]:not([data-maintenance])"):
        date = item.css_first("time[datetime]")
        title = item.css_first("p")
        if not date or not title:
            continue
        day = escape(date.attrs["datetime"])
        text = title.text(strip=True)
        if not text:
            continue
        text = escape(text)
        rows.append(f'<li><time datetime="{day}">{day}</time><span>{text}</span></li>')
        if len(rows) == 3:
            break
    if not rows:
        return ""
    return '<ul class="ujn-home-changes">' + "".join(rows) + "</ul>"


def on_page_content(html, *, page, files, **kwargs):
    if page.file.src_uri != "index.md" or MARKER not in html:
        return html
    log = files.get_file_from_path("changelog.md")
    return html.replace(MARKER, recent_updates(log.content_string) if log else "")
