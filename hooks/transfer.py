"""转专业指南从已发布的历年资料读取拟接收人数，并链接回原专业章节。"""

from html import escape
from pathlib import Path
import re
from urllib.parse import urlsplit

from selectolax.lexbor import LexborHTMLParser, create_tag

FOLDER = "green-book/major-transfer/"
HISTORY = {2025: "2024-2025-2", 2024: "2023-2024-2"}
START = "<!-- ujn-transfer-start -->"
END = "<!-- ujn-transfer-end -->"


def on_page_content(html, *, page, **kwargs):
    years = {f"{FOLDER}{name}.md": year for year, name in HISTORY.items()}
    year = years.get(page.file.src_uri)
    if not year:
        return html
    # “与某专业完全一致”在长文里很难回找。直接解析同学院本页已有的专业标题。
    tree = LexborHTMLParser(html)
    school = {}
    college = ""
    for node in tree.body.iter():
        if node.tag == "h2":
            school = {}
            college = node.text(strip=True)
        elif node.tag == "h3":
            major = node.text(strip=True).removesuffix("专业")
            school[major] = node.attrs["id"]
            node.attrs["data-history-major"] = str(year)
            table = plan_table(node)
            table.attrs["class"] = "ujn-transfer-plan"
            caption = create_tag("caption")
            caption.inner_html = (
                f'<span>{year} 春 · {escape(college)}</span>'
                f'<a data-history-link="{escape(major)}" href="../guide/#plans" '
                f'aria-label="查历年方案，{escape(major)}">查历年方案</a>'
            )
            table.css_first("thead").insert_before(caption)
        elif node.tag == "p" and not node.css("a"):
            match = re.fullmatch(r"与(.+?专业)((?:要求)?(?:完全一致|相同).*)", node.text(strip=True))
            if not match:
                continue
            anchor = school.get(match[1].removesuffix("专业"))
            if not anchor:
                raise ValueError(f"转专业资料缺少引用目标 {match[1]}")
            node.inner_html = f'与<a href="#{escape(anchor)}">{escape(match[1])}</a>{escape(match[2])}'
    return tree.body.inner_html


def plan_table(heading):
    table = heading.next
    while table and table.tag == "-text":
        table = table.next
    if not table or table.tag != "table" or not table.css_first("thead"):
        raise ValueError(f"转专业栏目缺少计划表 {heading.text(strip=True)}")
    return table


def read_plans(tree, year):
    """只读取专业标题紧随的拟接收计划表，排除已修课程、学分等其他表。"""
    school = None
    records = {}
    for node in tree.css(".ujn-page h2[id], .ujn-page h3[id]"):
        if node.tag == "h2":
            school = node.text(strip=True)
            continue
        major = node.text(strip=True).removesuffix("专业")
        table = plan_table(node)
        key = (school, major)
        if not school or not major or key in records:
            raise ValueError(f"{year} 年转专业栏目或表格异常 {key}")
        header = [cell.text(strip=True) for cell in table.css("thead th")]
        cells = [cell.text(strip=True) for cell in table.css("tbody td")]
        if (header != ["专业或大类", f"{year - 1}级在校生人数", "拟接收计划人数"]
                or len(cells) != 3 or not cells[1].isdigit() or not cells[2].isdigit()
                or int(cells[2]) > int(cells[1])):
            raise ValueError(f"{year} 年转专业数据列需要核对 {key}")
        records[key] = (cells[0], cells[2], node.attrs["id"])
    return records


def group_html(school, href, plans):
    link = urlsplit(href)
    if (link.scheme, link.netloc, link.path) != ("https", "jwc.ujn.edu.cn", "/system/_content/download.jsp"):
        raise ValueError(f"学院方案应链接到教务处下载页 {school}")
    rows = []
    for major, records in plans.items():
        categories = " ".join(dict.fromkeys(entry[0] for entry in records.values()))
        links = []
        for year, folder in HISTORY.items():
            if year not in records:
                links.append(f'<span>{year} 春 · 未收录</span>')
                continue
            _, count, anchor = records[year]
            label = f"{year} 春 · {count} 人"
            links.append(f'<a href="../{folder}/#{escape(anchor)}" aria-label="{label}，'
                         f'查看{escape(major)}当年方案">{label}</a>')
        rows.append(f'<div class="ujn-transfer-row" data-categories="{escape(categories)}">'
                    f'<strong>{escape(major)}</strong><div>{"".join(links)}</div></div>')
    name = escape(school)
    return (
        f'<details class="ujn-transfer-school"><summary>{name}</summary>'
        f'<a class="ujn-transfer-original" data-school="{name}" href="{escape(href)}" '
        f'target="_blank" rel="noopener noreferrer" aria-label="2026 春 · 学院方案，教务处下载，{name}，在新标签页打开">'
        '<span>2026 春 · 学院方案</span><span aria-hidden="true">教务处下载 ↗</span></a>'
        + "".join(rows) + '</details>'
    )


def on_post_build(config, **kwargs):
    root = Path(config["site_dir"]) / FOLDER
    output = root / "guide/index.html"
    html = output.read_text(encoding="utf-8")
    if html.count(START) != 1 or html.count(END) != 1:
        raise ValueError("转专业指南缺少学院索引位置")
    index = LexborHTMLParser(html)
    schools = {}
    for link in index.css("[data-transfer-finder] a.ujn-transfer-original[data-school]"):
        school = link.attrs["data-school"]
        if school in schools:
            raise ValueError(f"转专业学院重复 {school}")
        schools[school] = (link.attrs["href"], {})
    if not schools:
        raise ValueError("转专业指南尚未收录学院")
    for year, folder in HISTORY.items():
        page = LexborHTMLParser((root / folder / "index.html").read_text(encoding="utf-8"))
        for (school, major), entry in read_plans(page, year).items():
            if school not in schools:
                raise ValueError(f"转专业资料中的学院未收录 {school}")
            schools[school][1].setdefault(major, {})[year] = entry

    # 在 Pagefind 与离线包之前写入正文。无脚本时仍可逐院展开，增量构建可重复执行。
    groups = "\n".join(group_html(school, href, data) for school, (href, data) in schools.items())
    head, rest = html.split(START)
    _, tail = rest.split(END)
    output.write_text(head + START + "\n" + groups + "\n" + END + tail, encoding="utf-8")
