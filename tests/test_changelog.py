"""「最近更新」页生成脚本的测试：解析、筛选、链接与页面标记。"""

from __future__ import annotations

import importlib.util
import re
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location(
    "build_changelog", PROJECT_ROOT / "scripts" / "site" / "build_changelog.py"
)
assert SPEC and SPEC.loader
changelog = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(changelog)

RECORD = changelog.RECORD
FIELD = changelog.FIELD


def log_entry(date: str, subject: str, paths: list[str]) -> str:
    return RECORD + date + FIELD + subject + "\n" + "\n".join(paths) + "\n"


class ParseLogTests(unittest.TestCase):
    def test_parses_date_subject_and_markdown_paths(self) -> None:
        raw = (
            log_entry("2026-10-07", "内容：新增舜耕校区食堂攻略", ["docs/site-guide/x.md", "docs/a.png"])
            + log_entry("2026-10-06", "重构：搬家", ["docs/pets/index.md"])
        )
        entries = changelog.parse_log(raw)
        self.assertEqual(len(entries), 2)
        self.assertEqual(entries[0]["date"], "2026-10-07")
        self.assertEqual(entries[0]["subject"], "内容：新增舜耕校区食堂攻略")
        # 只保留 .md，图片等附件不算「内容更新」
        self.assertEqual(entries[0]["pages"], ["docs/site-guide/x.md"])

    def test_ignores_blank_and_malformed_chunks(self) -> None:
        self.assertEqual(changelog.parse_log("\n\n"), [])
        self.assertEqual(changelog.parse_log("没有分隔符的垃圾"), [])


class FilterTests(unittest.TestCase):
    def entry(self, subject: str) -> dict[str, object]:
        return {"date": "2026-10-07", "subject": subject, "pages": ["docs/a.md"]}

    def test_maintenance_commits_are_kept_in_complete_history(self) -> None:
        for subject in [
            "重构：拆开主题覆盖层", "测试：补 5 个用例", "chore: bump deps", "文档：更新 BUILDING.md",
            "feat(pets): 主站搜索支持投稿 ID 精确查找", "fix(pets,admin): 下拉滚动条同步",
        ]:
            self.assertTrue(changelog.is_reader_relevant(self.entry(subject)), subject)

    def test_content_commits_are_shown(self) -> None:
        for subject in ["内容：新增舜耕校区食堂攻略", "修复：通知面板不再误关", "回退：下线宠物投稿系统", "添加校历"]:
            self.assertTrue(changelog.is_reader_relevant(self.entry(subject)), subject)

    def test_merge_commits_are_hidden(self) -> None:
        self.assertFalse(changelog.is_reader_relevant(self.entry("Merge pull request #3 from x/y")))


class ReaderSubjectTests(unittest.TestCase):
    def test_prefix_becomes_tag(self) -> None:
        self.assertEqual(changelog.reader_subject("功能：窄屏补上本页目录"), "✨ 窄屏补上本页目录")
        self.assertEqual(changelog.reader_subject("修复：面板不再误关"), "🛠️ 面板不再误关")
        self.assertEqual(changelog.reader_subject("回退：下线投稿系统"), "↩️ 下线投稿系统")

    def test_internal_details_are_stripped(self) -> None:
        cleaned = changelog.reader_subject("功能：接入综测计算器（纯静态资源 + 页面 + 构建校验）")
        self.assertEqual(cleaned, "✨ 接入综测计算器")
        cleaned = changelog.reader_subject("修复：恢复桌面端右侧「目录」栏（第 2 轮误开 toc.integrate）")
        self.assertEqual(cleaned, "🛠️ 恢复桌面端右侧「目录」栏")
        cleaned = changelog.reader_subject("功能：新增「本页目录」，本轮顺带修了两处指纹漂移")
        self.assertNotIn("本轮", cleaned)

    def test_plain_subject_is_kept(self) -> None:
        self.assertEqual(changelog.reader_subject("🐾 宠物页分页条主题化"), "🐾 宠物页分页条主题化")


class RenderTests(unittest.TestCase):
    def test_component_links_lead_to_the_service_without_displacing_original_pages(self) -> None:
        titles = changelog.nav_titles()
        links = changelog.published_links(titles)
        changes = log_entry("2026-12-27", "新增：双校区实景和电话分组", [
            "ui/src/components/CampusFinder.vue", "docs/tools/offline.md",
            "docs/site-guide/main-campus/teaching-10.md", "docs/disclaimer.md",
        ])
        block = changelog.render(changelog.parse_log(changes), titles, links)
        self.assertEqual(re.findall(r'href="([^"]+)"', block), [
            "../site-guide/", "../phone-book/", "../tools/offline/",
            "../site-guide/main-campus/teaching-10/", "../disclaimer/",
        ])
        self.assertNotIn("CampusFinder", block)

    def test_multiple_components_follow_subject_order_and_skip_duplicate_targets(self) -> None:
        titles = changelog.nav_titles()
        links = changelog.published_links(titles)
        changes = log_entry("2026-12-26", "新增：在月历联看课表", [
            "ui/src/components/DayAgenda.vue", "docs/tools/timetable.md", "docs/disclaimer.md",
            "ui/src/components/SchoolCalendar.vue",
        ])
        block = changelog.render(changelog.parse_log(changes), titles, links)
        self.assertEqual(re.findall(r'href="([^"]+)"', block),
                         ["../school-calendar/", "../tools/timetable/", "../disclaimer/"])

    def test_feature_links_require_component_subject_and_published_destination(self) -> None:
        titles = changelog.nav_titles()
        links = changelog.published_links(titles)
        for component, topic, target in (
            ("ClubFinder", "按兴趣查社团", "clubs/index.md"),
            ("OfflinePanel", "安装到主屏幕", "tools/offline.md"),
            ("TableReader", "按赛道查奖项", "green-book/scholarship/honor-award.md"),
            ("TableReader", "核对推免分值", "green-book/academic/postgraduate-recommendation.md"),
            ("ImportReview", "导入课表可跳过重叠", "tools/timetable.md"),
            ("CalendarReview", "导出校历", "school-calendar/index.md"),
            ("GradeReview", "按学期核对成绩单", "tools/targets.md"),
            ("RoomControls", "门牌补全", "site-guide/main-campus/teaching-10.md"),
            ("ProgramFinder", "对照专业方案", "green-book/academic/curriculum.md"),
            ("SupportDraft", "复制报修描述", "tools/support.md"),
        ):
            with self.subTest(component):
                path = f"ui/src/components/{component}.vue"
                def render(title, source, live):
                    entries = changelog.parse_log(log_entry("2026-12-27", title, [source]))
                    return changelog.render(entries, titles, live)

                self.assertIn(f'href="{links[target]}"', render(topic, path, links))
                self.assertNotIn('href=', render(topic, "private/" + path, links))
                self.assertNotIn('href=', render("修复：键盘操作", path, links))
                self.assertNotIn('href=', render(topic, path, {}))
                self.assertNotIn('<img', render(topic + '<img src="/private">', path, links))

    def test_every_feature_declares_a_live_page_and_component(self) -> None:
        links = changelog.published_links(changelog.nav_titles())
        for name, _, destination in changelog.FEATURE_PAGES:
            self.assertIn(destination, links)
            self.assertTrue((changelog.PROJECT_ROOT / "ui/src/components" / (name + ".vue")).is_file(), name)

    def test_live_destinations_avoid_retired_pages_and_choose_the_tool_first(self) -> None:
        titles = changelog.nav_titles()
        links = changelog.published_links(titles)
        self.assertNotIn("tools/grade-export.md", links)
        self.assertNotIn("changelog.md", links)
        self.assertEqual(links["phone-book/index.md"], "../phone-book/")
        pages = ["docs/disclaimer.md", "docs/tools/grade-export.md", "docs/tools/targets.md"]
        result = changelog.scope_links(pages, "成绩规划", titles, links)
        self.assertTrue(result.startswith('<a href="../tools/targets/">成绩规划</a>'))
        self.assertIn("成绩导出", result)
        self.assertNotIn("grade-export", result)

    def test_both_libraries_have_distinct_labels_and_file_names_do_not_leak(self) -> None:
        titles = changelog.nav_titles()
        links = changelog.published_links(titles)
        pages = [f"docs/site-guide/{campus}-campus/library.md" for campus in ("main", "shungeng")]
        pages.append("docs/site-guide/shungeng-campus/library-faq.md")
        result = changelog.scope_links(pages, "图书馆", titles, links)
        self.assertEqual(result.count("href="), 3)
        self.assertIn(">主校区图书馆</a>", result)
        self.assertIn(">舜耕校区图书馆</a>", result)
        self.assertIn(">舜耕图书馆常见问题</a>", result)
        self.assertEqual(changelog.scope_links(["docs/cats.md"], "标题", {"cats.md": "<foo>"}, {}), "&lt;foo&gt;")

    def test_history_does_not_pollute_search_or_display_file_names(self) -> None:
        pages = ["docs/changelog.md", "docs/disclaimer.md", "docs/tools/grade-export.md"]
        block = changelog.render([{"date": "2026-12-15", "subject": "功能：查看校历", "pages": pages}],
                                 changelog.nav_titles())
        self.assertIn('aria-label="更新记录" data-pagefind-ignore', block)
        self.assertIn('免责声明 · 成绩导出', block)
        self.assertNotIn('最近更新', block)
        self.assertIn('查看校历', block)

    def test_only_the_home_summary_skips_maintenance(self) -> None:
        entries = [{"date": "2026-12-15", "subject": title, "pages": []}
                   for title in ("部署：更新工具链", "功能：提供新生指南", "修复：搜索按钮可见")]
        block = changelog.render(entries, {})
        self.assertEqual(block.count("data-maintenance"), 1)
        self.assertEqual(block.count("data-change-item"), 3)
        self.assertIn("更新工具链", block)

    def test_links_use_nav_titles_and_fall_back_to_file_stem(self) -> None:
        entries = [{"date": "2026-10-07", "subject": "内容：新增攻略", "pages": ["docs/phone-book/colleges.md", "docs/unknown/thing.md"]}]
        block = changelog.render(entries, {"phone-book/colleges.md": "📞 电话大全"})
        self.assertIn('datetime="2026-10-07"', block)
        self.assertIn('📝 新增攻略', block)
        self.assertIn('📞 电话大全 · thing', block)
        self.assertTrue(block.startswith(changelog.START))
        self.assertTrue(block.endswith(changelog.END))

    def test_keeps_entire_history_for_pagination_and_escapes_html(self) -> None:
        entries = [{"date": "2026-10-07", "subject": '<script>alert(1)</script>' + "长" * 200, "pages": []} for _ in range(135)]
        block = changelog.render(entries, {})
        self.assertEqual(block.count('data-change-item'), 135)
        self.assertNotIn('<script>', block)
        self.assertIn('&lt;script&gt;', block)
        self.assertIn('data-page-size="10"', block)

    def test_empty_history_renders_placeholder(self) -> None:
        self.assertIn("暂时还没有更新记录", changelog.render([], {}))

    def test_page_link_handles_directory_urls(self) -> None:
        self.assertEqual(changelog.page_link("docs/pets/index.md"), "pets.md")
        self.assertEqual(changelog.page_link("docs/green-book.md"), "green-book.md")
        self.assertIsNone(changelog.page_link("docs/index.md"))
        self.assertIsNone(changelog.page_link("docs/a.png"))


class RepositoryPageTests(unittest.TestCase):
    def test_committed_page_has_markers_and_entries(self) -> None:
        document = changelog.PAGE.read_text(encoding="utf-8")
        self.assertIn(changelog.START, document)
        self.assertIn(changelog.END, document)
        block = document.split(changelog.START, 1)[1].split(changelog.END, 1)[0]
        items = [line for line in block.splitlines() if 'data-change-item' in line]
        self.assertTrue(items, "更新记录不该是空的，跑一下 python scripts/site/build_changelog.py")
        for line in items:
            self.assertRegex(line, r'datetime="\d{4}-\d{2}-\d{2}"')

    def test_nav_titles_are_readable(self) -> None:
        titles = changelog.nav_titles()
        self.assertTrue(titles, "没能从 mkdocs.yml 里读出导航标题（可能是自定义 YAML 标签没被忽略）")
        self.assertTrue(any("宠物" in title for title in titles.values()))


if __name__ == "__main__":
    unittest.main()
