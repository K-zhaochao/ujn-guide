"""从更新记录和校历提取首页摘要，不在浏览器里额外请求整页。"""

from datetime import date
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
    calendar = files.get_file_from_path("school-calendar/index.md")
    if calendar:
        term = LexborHTMLParser(calendar.content_string).css_first("[data-term-start]")
        if term:
            start = date.fromisoformat(term.attrs["data-term-start"])
            weeks = int(term.attrs["data-term-weeks"])
            exams = int(term.attrs["data-term-exams"])
            if start.weekday() != 0 or not 1 <= exams <= weeks <= 52:
                raise ValueError("校历需从周一开始，集中考试周应在学期内")
            # 解析器可能将标记序列化为 data-ujn-today=""，保留原属性及其值。
            attrs = f'data-term-start="{start}" data-term-weeks="{weeks}" data-term-exams="{exams}"'
            html = html.replace("data-ujn-today", f"{attrs} data-ujn-today", 1)
    return html.replace(MARKER, recent_updates(log.content_string) if log else "")
