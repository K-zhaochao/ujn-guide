"""让首页与个人课表共用已核对的校历，构建时直接提取更新摘要。"""

from datetime import date, time, timedelta
from html import escape
import json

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


def read_calendar(source):
    document = LexborHTMLParser(source)
    terms = []
    previous = None
    for node in document.css("[data-term-start]"):
        attrs = node.attrs
        start = date.fromisoformat(attrs["data-term-start"])
        weeks = int(attrs["data-term-weeks"])
        exams = int(attrs["data-term-exams"])
        if start.weekday() != 0 or not 1 <= weeks <= 52 or not 0 <= exams <= weeks:
            raise ValueError("校历需从周一开始，集中考试周应在学期内，无考试周时标为 0")
        last = start + timedelta(weeks=weeks, days=-1)
        end = date.fromisoformat(attrs["data-term-end"]) if "data-term-end" in attrs else last
        if not last - timedelta(days=6) <= end <= last or (previous and start <= previous):
            raise ValueError("请按日期排列学期，确认学期没有重叠且结束日在最后一周")
        previous = end
        item = dict(term=start.isoformat(), weeks=weeks, exams=exams, name=attrs.get("data-term-name", ""))
        if end != last:
            item["until"] = end.isoformat()
        terms.append(item)

    periods = []
    for i, node in enumerate(document.css("[data-class-period]"), 1):
        if not node.text(strip=True).startswith(f"第 {i} 节"):
            raise ValueError("作息表节次必须连续")
        begin, finish = [time.fromisoformat(t.text(strip=True)).strftime("%H:%M") for t in node.css("time")]
        if finish <= begin or (periods and periods[-1][1] > begin):
            raise ValueError("上课时间须早于下课时间，节次不能重叠")
        periods.append([begin, finish])
    return terms, periods


def attribute(data):
    return escape(json.dumps(data, ensure_ascii=False, separators=(",", ":")))


def on_page_content(html, *, page, files, **kwargs):
    marker = {
        "index.md": "data-ujn-today",
        "tools/timetable.md": "data-ujn-timetable",
        "tools/study.md": "data-ujn-study",
    }.get(page.file.src_uri)
    if not marker:
        return html
    calendar = files.get_file_from_path("school-calendar/index.md")
    if calendar:
        terms, periods = read_calendar(calendar.content_string)
        if terms:
            # 解析器可能将标记序列化为 data-ujn-today=""，保留原属性及其值。
            first = terms[0]
            attrs = (f'data-term-start="{first["term"]}" data-term-weeks="{first["weeks"]}" '
                     f'data-term-exams="{first["exams"]}" data-terms="{attribute(terms)}"')
            if marker == "data-ujn-study":
                attrs = f'data-terms="{attribute(terms)}"'
            elif marker == "data-ujn-timetable" and periods:
                attrs += f' data-periods="{attribute(periods)}"'
            html = html.replace(marker, f"{attrs} {marker}", 1)
    if MARKER not in html:
        return html
    log = files.get_file_from_path("changelog.md")
    return html.replace(MARKER, recent_updates(log.content_string) if log else "")
