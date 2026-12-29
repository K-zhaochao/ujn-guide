"""Verify the static site assets produced by the strict MkDocs build."""

from __future__ import annotations

import sys
from html.parser import HTMLParser
from pathlib import Path
import re


PROJECT_ROOT = Path(__file__).resolve().parent.parent
SITE_DIR = PROJECT_ROOT / "site"
ZONGCE_PAGE = Path("green-book/scholarship/zongce-calculator/index.html")
ZONGCE_REPOSITORY = "https://github.com/WHHWWHHWWHHWWHHW/zongce-calculator"
REQUIRED_FILES = (
    SITE_DIR / "index.html",
    SITE_DIR / "pets" / "index.html",
    SITE_DIR / "pagefind" / "pagefind.js",
    SITE_DIR / "site-guide" / "finder.json",
    SITE_DIR / "phone-book" / "finder.json",
    SITE_DIR / "clubs" / "finder.json",
    SITE_DIR / "green-book" / "academic" / "curriculum" / "programs.json",
    SITE_DIR / "site-guide" / "map" / "index.html",
    SITE_DIR / "site-guide" / "main-campus" / "teaching-10" / "index.html",
    SITE_DIR / "tools" / "timetable" / "index.html",
    SITE_DIR / "tools" / "study" / "index.html",
    SITE_DIR / "assets" / "lexsched" / "login.html",
    SITE_DIR / "assets" / "lexsched" / "connector.js",
    SITE_DIR / "assets" / "fonts" / "campus-serif.woff2",
    SITE_DIR / "tools" / "targets" / "index.html",
    SITE_DIR / "tools" / "offline" / "index.html",
    SITE_DIR / "tools" / "backup" / "index.html",
    SITE_DIR / "assets" / "workbook" / "fflate.js",
    SITE_DIR / "assets" / "workbook" / "fflate-LICENSE.txt",
    SITE_DIR / "campus-pack.bin",
    SITE_DIR / "campus-pack.json",
    SITE_DIR / "campus-sw.js",
    SITE_DIR / "manifest.webmanifest",
    *(SITE_DIR / "assets" / "images" / name for name in (
        "campus-tour.svg", "campus-library.svg", "map-main.svg", "map-shungeng.svg", "map-card.svg",
        "library-dusk.webp", "library-dusk-sm.webp", "student-life.webp", "services.svg", "handbook.webp",
        "map-model.webp", "campus-walk.webp",
        *(f"campus-edition-{photo}{suffix}.webp" for photo in ("library", "track", "square")
          for suffix in ("", "-sm", "-md")),
        *(f"sections/{tile}.webp" for tile in ("guide", "rules", "repair", "network", "books", "student-life-sm", "study")),
        "app-192.png", "app-512.png", "app-icon.svg", "shortcuts.svg",
        "app-ujn-64.png", "app-ujn-128.png", "app-ujn-128.webp", "app-ujn-180.png", "app-ujn-192.png",
        "app-ujn-512.png", "app-ujn-maskable.png",
    )),
    *(SITE_DIR / "assets" / "stylesheets" / name for name in (
        "home.css", "navigation.css", "campus-map.css", "timetable.css", "targets.css",
        "offline.css", "backup.css", "quick-access.css", "room-plan.css", "curriculum.css", "transfer.css",
    )),
    *(SITE_DIR / "javascripts" / name for name in (
        "finder.js", "clubs.js", "campus-index.js", "calendar.js", "academic-calendar.js",
        "select-menu.js", "search.js", "personal.js",
        "saved.js", "agenda.js", "appearance.js", "arrival.js", "schedule.js", "timetable.js", "lexsched.js",
        "campus-map.js", "targets.js",
        "offline.js", "offline-pack.js", "schedule-transfer.js", "navigation.js", "contacts.js",
        "backup.js", "workbook.js", "quick-access.js", "directory.js", "photos.js",
        "room-plan.js", "room-index.js", "curriculum.js", "major-names.js", "transfer.js",
    )),
    SITE_DIR / ZONGCE_PAGE,
    *(SITE_DIR / "assets" / "zongce-calculator" / name for name in (
        "calculator-core.js", "calculator.js", "calculator.css",
        "LICENSE.txt", "NOTICE.txt", "author-support.jpg",
    )),
)


class SiteBuildVerificationError(RuntimeError):
    """Raised when a required static-site artifact is missing or malformed."""


def same_content(source: Path, target: Path) -> bool:
    # filecmp 即使 shallow=False 仍按路径、文件大小和修改时间缓存结果。
    # 连续构建可能在同一时间戳内覆盖同长度文件，每轮都直接核对字节。
    chunk_size = 128 * 1024
    with source.open("rb") as original, target.open("rb") as published:
        while True:
            chunk = original.read(chunk_size)
            if chunk != published.read(chunk_size):
                return False
            if not chunk:
                return True


def verify_content(site: Path, docs: Path, baseline: Path) -> tuple[int, int]:
    """保留 Vue 迁移前的固定地址，同时核验本次构建中新增的页面和附件。"""
    sources = {p.relative_to(docs) for p in docs.rglob("*")
               if p.is_file() and p.suffix not in {".js", ".css"} and not p.name.startswith(".")}
    # 用 POSIX 名称比较，避免 Windows 不区分大小写而漏报对 Pages 地址的更改。
    expected = set(baseline.read_text(encoding="utf-8").splitlines())
    lost = sorted(expected - {p.as_posix() for p in sources})
    if lost:
        raise SiteBuildVerificationError("缺少原有内容或路径已改变：" + "、".join(lost[:10]))

    pages = 0
    for path in sorted(sources):
        if path.suffix == ".md":
            output = path.with_suffix(".html") if path.name == "index.md" else path.with_suffix("") / "index.html"
            target = site / output
            if not target.is_file() or "data-pagefind-body" not in target.read_text(encoding="utf-8"):
                raise SiteBuildVerificationError(f"未发布正文：{path.as_posix()}")
            pages += 1
        elif not (site / path).is_file() or not same_content(docs / path, site / path):
            raise SiteBuildVerificationError(f"附件未发布或与源文件不符：{path.as_posix()}")
    return pages, len(sources) - pages


class CalculatorPageParser(HTMLParser):
    """Inspect elements, not escaped HTML accidentally rendered as code blocks."""

    def __init__(self) -> None:
        super().__init__()
        self.control_ids: set[str] = set()
        self.has_repository_button = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        if tag in {"input", "textarea"} and attributes.get("id"):
            self.control_ids.add(attributes["id"])
        if tag == "a" and attributes.get("href") == ZONGCE_REPOSITORY:
            if "zc-repo-button" in (attributes.get("class") or "").split():
                self.has_repository_button = True


def verify_site(site_dir: Path = SITE_DIR) -> int:
    for file_path in REQUIRED_FILES:
        relative_path = file_path.relative_to(SITE_DIR)
        candidate = site_dir / relative_path
        if not candidate.is_file() or candidate.stat().st_size == 0:
            raise SiteBuildVerificationError(f"缺少或为空的构建产物：site/{relative_path.as_posix()}")

    home = (site_dir / "index.html").read_text(encoding="utf-8")
    if not re.match(r"\s*<!doctype\s+html\s*>", home, re.IGNORECASE) or "\ufeff" in home:
        raise SiteBuildVerificationError("首页 HTML 缺少 DOCTYPE 或含有 BOM 正文字符，会产生顶部空白与兼容模式")
    pets_page = (site_dir / "pets" / "index.html").read_text(encoding="utf-8")
    if "宠物收集录" not in pets_page:
        raise SiteBuildVerificationError("已知页面 pets/index.html 未包含预期标题")

    calculator = CalculatorPageParser()
    calculator.feed((site_dir / ZONGCE_PAGE).read_text(encoding="utf-8"))
    if not {"zc-gpa", "zc-quality", "zc-import-text"}.issubset(calculator.control_ids):
        raise SiteBuildVerificationError("综测计算器缺少实际表单控件，请检查 Markdown 是否将 HTML 转成了代码块")
    if not calculator.has_repository_button:
        raise SiteBuildVerificationError("综测计算器缺少原作者开源仓库按钮")

    pagefind_files = [file_path for file_path in (site_dir / "pagefind").rglob("*") if file_path.is_file()]
    if len(pagefind_files) < 2:
        raise SiteBuildVerificationError("Pagefind 索引产物不完整")

    return len(pagefind_files)


def verify_release() -> int:
    file_count = verify_site()
    pages, assets = verify_content(SITE_DIR, PROJECT_ROOT / "docs",
                                   PROJECT_ROOT / "tests/fixtures/content-paths.txt")
    print(f"[verify-site] 保留原有地址，{pages} 页正文已发布，{assets} 个静态文件和附件逐字节一致")
    return file_count


def main() -> None:
    try:
        file_count = verify_release()
    except SiteBuildVerificationError as error:
        print(f"[verify-site] {error}", file=sys.stderr)
        raise SystemExit(1) from error
    print(f"[verify-site] 通过，{file_count} 个 Pagefind 文件，已检查地图、课表、成绩规划、离线包、图鉴与综测计算器")


if __name__ == "__main__":
    main()
