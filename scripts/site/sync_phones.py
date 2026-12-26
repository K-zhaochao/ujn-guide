"""从手动保存的学校电话查询页校对通讯录。默认只比对，--write 才改动 Markdown。"""

import argparse
from pathlib import Path
import re
from typing import Iterable

from selectolax.lexbor import LexborHTMLParser

ROOT = Path(__file__).resolve().parents[2] / "docs" / "phone-book"
FILES = ("organizations.md", "colleges.md", "research-platforms.md")
SOURCE = "https://www.ujn.edu.cn/xysh/dhcx.htm"


def number(raw: str) -> list[str]:
    """按校方公布的拨入规则展开四位尾号，不从五位内线推测外线。"""
    interval = re.fullmatch(r"([0-9]{4})-([0-9]{4})", raw)
    if interval:
        first, last = interval.groups()
        if last <= first or first[0] != last[0] or int(last) - int(first) > 30:
            raise ValueError(f"请核对号码段 {raw}")
        return [number(f"{n:04d}")[0] for n in range(int(first), int(last) + 1)]
    if re.fullmatch(r"6[0-9]{4}", raw):
        return [f"校内 {raw}（外线请核实）"]
    match = re.fullmatch(r"([0-9]{4}|[0-9]{8})(?:-([0-9]{3}))?(（(?:东|西|舜耕)）)?", raw)
    if not match:
        raise ValueError(f"无法识别 {raw}，请核对原文")
    line, ext, campus = match.groups()
    if len(line) == 4:
        line = {"6": "8973", "0": "8297"}.get(line[0], "8276") + line
    return ["0531-" + line + (f"（转 {ext}）" if ext else "") + (campus or "")]


def clean(value: str) -> str:
    return " ".join(value.split())


def key(title: str) -> str:
    # 只忽略已知的空格、分隔符和官方物理学院标题的重字。保持页面原有顺序和书签。
    title = title.replace("物理科学与技术学院院", "物理科学与技术学院")
    return re.sub(r"[、\s]", "", title.replace(")", "）"))


def pairs(cells: list[str]) -> Iterable[tuple[str, str]]:
    if len(cells) == 1:
        yield "统一联系电话", cells[0]
        return
    if len(cells) % 2 and cells[-1]:
        raise ValueError(f"无法配对 {cells}")
    for name, raw in zip(cells[::2], cells[1::2]):
        if not name and not raw:
            continue
        if not name or not raw or re.search(r"[\[\]|<>{}*_\\`]", name):
            raise ValueError(f"需人工确认 {cells}")
        # 兼容校区分列之前已有的置顶键。标签仍跟着各自的号码。
        if "（西）" in raw and "（东）" in raw:
            name += "西/东"
        yield name, raw


def parse(snapshot: bytes) -> dict[str, list[str]]:
    doc = LexborHTMLParser(snapshot)
    groups = {}
    for table in doc.css("#vsb_content .org-column-items-table"):
        title = table.parent.prev
        while title and not title.text(strip=True):
            title = title.prev
        if not title or "org-column-title" not in title.attrs.get("class", "").split():
            raise ValueError("找不到电话表前的单位名称")
        # 部分单位的标题中还嵌有拨号说明，跳过其子节点。
        name = key(title.text(deep=False, strip=True))
        if not name or name in groups:
            raise ValueError(f"分组缺失或重复 {name}")
        rows = []
        for row in table.css("tr"):
            cells = [clean(cell.text(separator=" ", strip=True)) for cell in row.css("td")]
            for office, raw in pairs(cells):
                phones = [n for item in raw.split() for n in number(item)]
                line = f"    |{office}|{'<br>'.join(phones)}|"
                if line not in rows:
                    rows.append(line)
        if not rows:
            raise ValueError(f"空分组 {name}")
        groups[name] = rows
    if not groups:
        raise ValueError("没有找到学校电话表")
    return groups


def render(groups: dict[str, list[str]], directory: Path = ROOT) -> dict[Path, str]:
    remaining = dict(groups)
    result = {}
    for filename in FILES:
        path = directory / filename
        current = path.read_text(encoding="utf-8")
        content = [current.partition("\n## ")[0].rstrip()]
        headings = re.findall(r"^(## [一二三四五六七八九十]+、(.+))$", current, re.M)
        for full_heading, heading in headings:
            title = key(heading)
            if title not in remaining:
                raise ValueError(f"校方分组与原页面不一致，请核对 {heading}")
            rows = remaining.pop(title)
            content.extend([
                "", full_heading, "",
                f'??? info "展开 {len(rows)} 条联系方式"',
                "    |部门/职位|联系电话|", "    |----|----|", *rows,
            ])
        if not headings:
            raise ValueError(f"没有找到分组 {path}")
        result[path] = "\n".join(content) + "\n"
    if remaining:
        raise ValueError(f"有新单位，请先补充标题 {list(remaining)}")
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=f"比对学校通讯录 {SOURCE}")
    parser.add_argument("snapshot", type=Path, help="下载的学校电话查询页 HTML 文件")
    parser.add_argument("--write", action="store_true", help="核完全部分组后更新本地表格")
    args = parser.parse_args()
    groups = parse(args.snapshot.read_bytes())
    expected = render(groups)
    print(f"{len(groups)} 个分组，{sum(map(len, groups.values()))} 条联系方式")
    changed = False
    for path, text in expected.items():
        if path.read_text(encoding="utf-8") != text:
            print("更新" if args.write else "存在差异", path)
            changed = True
            if args.write:
                path.write_text(text, encoding="utf-8", newline="\n")
    return int(changed and not args.write)


if __name__ == "__main__":
    raise SystemExit(main())
