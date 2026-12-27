"""让首页与个人课表共用已核对的校历，构建时直接提取更新摘要。"""

from datetime import date, time, timedelta
from html import escape
import json
from pathlib import Path
import re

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
        link = item.css_first(".ujn-change__scope a[href]")
        href = (link.attrs["href"] or "") if link else ""
        # 仅复用更新页生成的站内目录链接，换算为从首页出发的相对路径。
        if re.fullmatch(r"\.\./(?:[\w-]+/)+", href):
            name = escape(link.text(strip=True))
            text = f'<a href="{escape(href[3:])}">{text}<span class="ujn-visually-hidden">，查看{name}</span></a>'
        elif not link and "最近更新" in text:
            text = f'<a href="changelog/">{text}</a>'
        else:
            text = f"<span>{text}</span>"
        rows.append(f'<li><time datetime="{day}">{day}</time>{text}</li>')
        if len(rows) == 3:
            break
    if not rows:
        return ""
    return '<ul class="ujn-home-changes">' + "".join(rows) + "</ul>"


def check_milestones(panel, previous, end):
    """导出直接读取正文中的 time，避免另存一套报到日期。"""
    seen = set()
    milestones = panel.css("time[data-milestone]")
    if not milestones:
        raise ValueError("校历摘要中缺少可导出的关键日期")
    for node in milestones:
        attrs = node.attributes
        key = attrs["data-milestone"] or ""
        if (not re.fullmatch(r"[a-z0-9-]+", key) or key in seen or key == "exams"
                or key.startswith("week-")):
            raise ValueError("校历日期标识须唯一，不得与考试或周次重复")
        seen.add(key)
        if not (attrs.get("data-label") or "").strip() or attrs.get("data-audience") not in (
                None, "returning", "freshman"):
            raise ValueError("请填写校历日期名称并检查适用人群")
        start_text = attrs.get("datetime") or ""
        end_text = attrs.get("data-through", start_text) or ""
        begin, finish = date.fromisoformat(start_text), date.fromisoformat(end_text)
        if (begin.isoformat() != start_text or finish.isoformat() != end_text
                or not begin <= finish <= end or (previous and begin <= previous)):
            raise ValueError("请检查校历关键日期的格式、顺序和学期范围")


def read_calendar(source):
    document = LexborHTMLParser(source)
    terms = []
    previous = None
    nodes = document.css("[data-term-start]")
    panels = document.css("[data-term-summary]")
    if panels and len(panels) != len(nodes):
        raise ValueError("每个学期都需要一份校历摘要")
    for index, node in enumerate(nodes):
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
        if panels:
            check_milestones(panels[index], previous, end)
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


def on_page_context(context, *, page, config, **kwargs):
    """等正文插件剥离临时 html/body 外壳后再添加色板。"""
    if page.file.src_uri in {"index.md", "tools/index.md"} and "data-quick-edit" in page.content:
        # WebKit 在解析外部 <use> 的填色时会在当前文档内查找渐变。
        # 只给可显示快捷入口的两页补充色板，形状仍复用缓存中的同一份 SVG。
        sprite = Path(config["docs_dir"]) / "assets/images/shortcuts.svg"
        icons = LexborHTMLParser(sprite.read_text(encoding="utf-8"))
        colors = "".join(node.html for node in icons.css("symbol defs linearGradient"))
        page.content += ('<svg width="0" height="0" style="position:absolute" aria-hidden="true" '
                         f'focusable="false" data-quick-colors><defs>{colors}</defs></svg>')
    return context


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
