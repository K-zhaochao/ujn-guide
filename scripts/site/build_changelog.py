"""从完整 Git 历史生成全部更新记录；浏览器每页显示 10 条，无 JS 时保留全部记录。"""

from __future__ import annotations

import argparse
import html
import re
import subprocess
import sys
from difflib import SequenceMatcher
from pathlib import Path
from urllib.parse import quote

import yaml

PROJECT_ROOT = Path(__file__).resolve().parents[2]
PAGE = PROJECT_ROOT / "docs" / "changelog.md"
START = "<!-- changelog:start -->"
END = "<!-- changelog:end -->"
PAGE_SIZE = 10
MAX_LINKS = 3
MAX_SUBJECT = 80

# 有些功能更新只改了组件和说明页。组件和标题同时匹配时，优先给出实际使用入口。
# 目标仍须通过 published_links 的发布路径检查，不能从提交标题或文件名拼接网址。
FEATURE_PAGES = (
    ("CampusFinder", r"地点|实景|楼宇|门牌", "site-guide/index.md"),
    ("CampusFinder", r"电话|短号|通讯录", "phone-book/index.md"),
    ("ClubFinder", r"社团|学生组织", "clubs/index.md"),
    ("DayAgenda", r"日程|课表", "tools/timetable.md"),
    ("SchoolCalendar", r"周历|月历|校历|教学周", "school-calendar/index.md"),
    ("TableReader", r"绩点|成绩规则", "green-book/academic/score-rules.md"),
    ("TableReader", r"奖项|荣誉|表格检索|奖学金", "green-book/scholarship/honor-award.md"),
    ("ServiceCatalog", r"服务|工具", "tools/index.md"),
    ("ShortcutEditor", r"入口|快捷", "tools/index.md"),
    ("OfflinePanel", r"安装|主屏幕|离线", "tools/offline.md"),
    ("DirectoryFilter", r"电话|短号|科室", "phone-book/index.md"),
    ("DirectoryFilter", r"老乡|同乡", "hometown-groups/index.md"),
    ("PlannerPanel", r"日程|课表|课程冲突", "tools/timetable.md"),
    ("ImportReview", r"日程|课程|课表", "tools/timetable.md"),
    ("LessonRange", r"连堂|节次|课表", "tools/timetable.md"),
    ("CalendarReview", r"校历|教学周", "school-calendar/index.md"),
    ("CalendarReview", r"课表|日程", "tools/timetable.md"),
    ("GradeTargets", r"分数|目标|成绩|绩点|GPA", "tools/targets.md"),
    ("GradeReview", r"成绩单|绩点|GPA", "tools/targets.md"),
    ("ScoreResults", r"综测|综合测评|素质分", "green-book/scholarship/zongce-calculator.md"),
    ("BackupPanel", r"备份|换机|恢复", "tools/backup.md"),
    ("MapControls", r"地图|点位", "site-guide/map.md"),
    ("RoomControls", r"十教|门牌|教室", "site-guide/main-campus/teaching-10.md"),
    ("ProgramFinder", r"培养方案|专业方案|专业对比", "green-book/academic/curriculum.md"),
    ("ResourceSearch", r"转专业|往年计划", "green-book/major-transfer/guide.md"),
    ("ResourceSearch", r"阅览室|索书号", "site-guide/main-campus/library-shelves.md"),
    ("CourseLibrary", r"资料库|课程资料", "tools/library.md"),
    ("TableReader", r"推免|保送", "green-book/academic/postgraduate-recommendation.md"),
    ("StudyPlanner", r"自习|空档", "tools/study.md"),
    ("SupportDraft", r"报修|校园网|断网排查", "tools/support.md"),
    ("ArrivalChecklist", r"新生|报到", "campus-life/getting-started.md"),
    ("PetGallery", r"猫咪|宠物|图鉴", "pets/index.md"),
)

# 首页摘要跳过维护提交，完整更新页仍保留所有非合并提交。
INTERNAL_PREFIXES = (
    "重构", "测试", "构建", "部署", "性能", "文档", "验证", "维护", "发布",
    "chore", "refactor", "test", "tests", "build", "ci", "docs", "perf",
    # 约定式提交（feat(pets): …）是写给开发者的，读者看不懂括号里的模块名
    "feat(", "fix(", "style(", "perf(", "revert(",
)

# 分类前缀 -> 给读者看的标记（保留「这是什么类型的改动」这个信息）
TAGS = {
    "功能": "✨", "新增": "✨", "内容": "📝", "添加": "📝", "更新": "📝",
    "修复": "🛠️", "界面": "🎨", "优化": "🎨", "回退": "↩️", "信息架构": "🧭",
}

# 提交信息里对读者没意义的片段（重构过程、内部编号、技术特性名），展示前清掉
CLEANUPS = (
    (re.compile(r"（(?:[^（）]*(?:纯静态资源|构建校验|回归测试|指纹|脚本|接口)[^（）]*)）"), ""),
    (re.compile(r"（第\s*\d+\s*轮[^）]*）"), ""),
    (re.compile(r"[，,；;]?\s*(?:第\s*\d+\s*轮|本轮)[^，。；]*"), ""),
    (re.compile(r"\s*[（(]\s*[)）]"), ""),
)

RECORD = "\x1e"
FIELD = "\x1f"


def parse_log(raw: str) -> list[dict[str, object]]:
    """把 ``git log --pretty=format:%x1e%ad%x1f%s --name-only`` 的输出解析成提交列表。"""
    entries: list[dict[str, object]] = []
    for chunk in raw.split(RECORD):
        chunk = chunk.strip("\n")
        if not chunk:
            continue
        lines = chunk.split("\n")
        head = lines[0].split(FIELD)
        if len(head) != 2:
            continue
        date, subject = head[0].strip(), head[1].strip()
        paths = [line.strip() for line in lines[1:]]
        pages = [path for path in paths if path.endswith(".md")]
        matches = []
        for component, keywords, destination in FEATURE_PAGES:
            if f"ui/src/components/{component}.vue" in paths and (match := re.search(keywords, subject)):
                matches.append((match.start(), destination))
        features = list(dict.fromkeys(source for _, source in sorted(matches)))
        entries.append({"date": date, "subject": subject, "pages": pages, "features": features})
    return entries


def is_reader_relevant(entry: dict[str, object]) -> bool:
    return not str(entry["subject"]).startswith("Merge ")



class _Loader(yaml.SafeLoader):
    """mkdocs.yml 里有 !ENV 之类的自定义标签，SafeLoader 默认会报错，这里统一忽略。"""


_Loader.add_multi_constructor("!", lambda loader, suffix, node: None)
_Loader.add_multi_constructor("tag:yaml.org,2002:python/name:", lambda loader, suffix, node: None)


def nav_titles(project_root: Path = PROJECT_ROOT) -> dict[str, str]:
    """从 mkdocs.yml 的 nav 里取出「文件路径 -> 标题」，让更新记录里的页面名可读。"""
    try:
        config = yaml.load((project_root / "mkdocs.yml").read_text(encoding="utf-8"), Loader=_Loader) or {}
    except (OSError, yaml.YAMLError):
        return {}
    # 不在主导航或已经下线的页面，在历史记录里也保留可读的名称。
    titles = {
        "disclaimer.md": "免责声明",
        "tools/grade-export.md": "成绩导出",
        "tools/study.md": "自习助手",
        "tools/targets.md": "成绩规划",
        "tools/offline.md": "离线使用",
        "tools/backup.md": "备份与恢复",
        "clubs/societies/ftf-board-game.md": "FTF 桌游社",
        "site-guide/main-campus/library.md": "主校区图书馆",
        "site-guide/shungeng-campus/library.md": "舜耕校区图书馆",
        "site-guide/shungeng-campus/library-faq.md": "舜耕图书馆常见问题",
        "site-guide/shungeng-campus/library-guide.md": "舜耕新生入馆指南",
        "site-guide/shungeng-campus/library-rules.md": "舜耕图书阅览室规则",
    }

    def walk(node: object) -> None:
        if isinstance(node, list):
            for item in node:
                walk(item)
        elif isinstance(node, dict):
            for title, value in node.items():
                if isinstance(value, str) and value.endswith(".md"):
                    titles.setdefault(value, str(title))
                else:
                    walk(value)

    walk(config.get("nav"))
    return titles


def page_link(path: str) -> str | None:
    """把 docs/foo/index.md 之类转成站点内链接（use_directory_urls 的目录风格）。"""
    if not path.startswith("docs/") or not path.endswith(".md"):
        return None
    relative = path[len("docs/"):-len(".md")]
    if relative == "index":
        return None  # 首页单独处理，避免出现空链接
    if relative.endswith("/index"):
        relative = relative[: -len("/index")]
    return relative + ".md"


def reader_subject(subject: str) -> str:
    """把提交信息整理成给读者看的一句话：清掉内部细节，把类别前缀换成标记。"""
    text = subject.strip()
    for pattern, replacement in CLEANUPS:
        text = pattern.sub(replacement, text)
    text = re.sub(r"\s{2,}", " ", text).strip(" ，,；;、")
    for prefix, tag in TAGS.items():
        if text.startswith(prefix + "：") or text.startswith(prefix + ":"):
            return f"{tag} {text[len(prefix) + 1:].strip()}"
    return text


def published_links(titles: dict[str, str], project_root: Path = PROJECT_ROOT) -> dict[str, str]:
    """只为站点收录且仍在仓库内的正文生成相对链接。已下线的页面保留名称。"""
    docs = (project_root / "docs").resolve()
    current = {}
    for source in titles:
        path = (docs / source).resolve()
        link = page_link("docs/" + source)
        if (not link or link in {"changelog.md", "contribute.md"} or not path.is_relative_to(docs)
                or not path.is_file() or ".." in source.split("/")):
            continue
        current[source] = "../" + quote(link.removesuffix(".md"), safe="/") + "/"
    return current


def scope_links(pages, subject, titles, links, features=()):
    candidates = []
    for path in pages:
        link = page_link(str(path))
        if not link or link in {"changelog.md", "contribute.md"}:
            continue
        source = str(path)[len("docs/"):]
        label = titles.get(source, Path(link).stem)
        if not label:
            continue
        href = links.get(source)
        key = re.sub(r"^\W*(?:主校区|舜耕校区)?", "", label)
        # 一次更新也会改动入口和免责声明。名额有限，先列出与标题最相符的具体页面。
        shared = SequenceMatcher(None, key, subject).find_longest_match().size
        rank = (0, source == "disclaimer.md", -shared if shared > 1 else 0,
                source.endswith("/index.md"), not source.startswith("tools/")) if href else (1,)
        candidates.append((rank, label, href))

    labels = {}
    for _, label, href in sorted(candidates, key=lambda item: item[0]):
        text = html.escape(label)
        labels.setdefault(label, f'<a href="{html.escape(href, quote=True)}">{text}</a>' if href else text)
        if len(labels) >= MAX_LINKS:
            break
    # 额外入口不能挤掉历史记录本来带有的正文链接。
    tools = {}
    for source in features:
        if source in titles and source in links:
            label = titles[source]
            tools[label] = f'<a href="{html.escape(links[source], quote=True)}">{html.escape(label)}</a>'
            if len(tools) == 2:
                break
    for label, markup in labels.items():
        tools.setdefault(label, markup)
    return " · ".join(tools.values())


def render(entries: list[dict[str, object]], titles: dict[str, str] | None = None,
           links: dict[str, str] | None = None) -> str:
    titles = titles or {}
    selected = [entry for entry in entries if is_reader_relevant(entry)]
    # 保留更新页标题和简介的可检索性，避免历史提交里的关键词挤掉办事指南。
    body = [
        START,
        f'<section id="ujn-changelog" data-page-size="{PAGE_SIZE}" aria-label="更新记录" data-pagefind-ignore>',
        '<ol class="ujn-changelog__list">',
    ]
    for entry in selected:
        raw = str(entry["subject"]).lstrip("\ufeff")
        maintenance = " data-maintenance" if raw.lower().startswith(INTERNAL_PREFIXES) else ""
        subject = reader_subject(raw)
        subject = re.sub(r"^(?:feat|fix|style|refactor|chore|docs|test|ci|build|perf)(?:\([^)]*\))?:\s*", "", subject, flags=re.I)
        scope = scope_links(entry["pages"], subject, titles, links or {}, entry.get("features", ()))
        date = html.escape(str(entry['date']), quote=True)
        body.append(f'<li class="ujn-change" data-change-item{maintenance}><time datetime="{date}">{date}</time>'
                    f'<div><p>{html.escape(subject)}</p>' +
                    (f'<span class="ujn-change__scope">{scope}</span>' if scope else '') + '</div></li>')
    body.extend(['</ol>', '<nav class="ujn-pagination" data-change-pagination aria-label="更新记录分页" hidden></nav>'])
    if not selected:
        body.append('<p>暂时还没有更新记录。</p>')
    body.extend(['</section>', END])
    return "\n".join(body)


def read_log(project_root: Path = PROJECT_ROOT) -> list[dict[str, object]]:
    result = subprocess.run(
        ["git", "log", f"--pretty=format:{RECORD}%ad{FIELD}%s", "--date=short", "--name-only", "--no-merges"],
        cwd=project_root,
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(f"git log 执行失败：{result.stderr.strip()}")
    return parse_log(result.stdout)


def replace_block(document: str, block: str) -> str:
    start = document.find(START)
    end = document.find(END)
    if start < 0 or end < 0 or end < start:
        raise SystemExit(f"{PAGE.relative_to(PROJECT_ROOT)} 里找不到 {START} / {END} 标记")
    return document[:start] + block + document[end + len(END):]


def main() -> None:
    parser = argparse.ArgumentParser(description="生成「最近更新」页")
    parser.add_argument("--check", action="store_true", help="只校验标记区存在")
    args = parser.parse_args()

    document = PAGE.read_text(encoding="utf-8")
    if args.check:
        if START not in document or END not in document:
            raise SystemExit(f"{PAGE.relative_to(PROJECT_ROOT)} 缺少 changelog 标记区")
        print("[changelog] 标记区正常")
        return

    try:
        entries = read_log()
    except RuntimeError as error:
        print(f"[changelog] 跳过生成：{error}", file=sys.stderr)
        return

    titles = nav_titles()
    block = render(entries, titles, published_links(titles))
    updated = replace_block(document, block)
    shown = sum(1 for line in block.splitlines() if 'data-change-item' in line)
    if updated != document:
        PAGE.write_text(updated, encoding="utf-8", newline="\n")
        print(f"[changelog] 已更新 {PAGE.relative_to(PROJECT_ROOT)}：{shown} 条读者可见的更新")
    else:
        print(f"[changelog] 无需更新（{shown} 条）")


if __name__ == "__main__":
    main()
