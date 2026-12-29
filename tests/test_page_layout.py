"""Render the content-aware template, including GitHub Pages base-path handling."""
from pathlib import Path
from types import SimpleNamespace
import unittest
from jinja2 import Environment, DictLoader
from markdown import markdown
from selectolax.lexbor import LexborHTMLParser
from hooks.home import recent_updates

ROOT = Path(__file__).resolve().parent.parent

class PageLayoutTests(unittest.TestCase):
    def render(self, src):
        env = Environment(loader=DictLoader({
            'layout': (ROOT / 'overrides/partials/page-layout.html').read_text(encoding='utf-8'),
            'partials/grade-import.html': (ROOT / 'overrides/partials/grade-import.html').read_text(encoding='utf-8'),
            'partials/content.html': '<h1>原始标题</h1><p>原始正文</p>',
        }), autoescape=True)
        env.filters['url'] = lambda path: '/ujn-guide/' + path
        return env.get_template('layout').render(page=SimpleNamespace(file=SimpleNamespace(src_uri=src)))

    def test_all_content_types_are_static_and_preserve_content(self):
        cases = {'index.md':'home', 'site-guide/index.md':'hub',
                 'site-guide/main-campus/canteen-1.md':'place',
                 'green-book/academic/score-rules.md':'reading',
                 'green-book/academic/curriculum.md':'curriculum',
                 'green-book/academic/curriculum/business-school.md':'curriculum',
                 'green-book/major-transfer/guide.md':'transfer',
                 'phone-book/colleges.md':'directory', 'hometown-groups/index.md':'directory',
                 'campus-life/index.md':'hub', 'clubs/societies/index.md':'hub', 'rules/teaching/student-status.md':'reading',
                 'pets/index.md':'gallery', 'school-calendar/index.md':'calendar',
                 'tools/index.md':'hub', 'tools/library.md':'tool', 'tools/timetable.md':'tool',
                 'tools/backup.md':'tool', 'tools/targets.md':'tool', 'tools/offline.md':'tool',
                 'tools/support.md':'tool',
                 'tools/study.md':'tool',
                 'site-guide/main-campus/library-shelves.md':'place',
                 'contribute/index.md':'community',
                 'changelog.md':'updates', 'green-book/scholarship/zongce-calculator.md':'tool'}
        for src, kind in cases.items():
            with self.subTest(src=src):
                html = self.render(src)
                self.assertIn(f'data-page-kind="{kind}"', html)
                self.assertIn('data-pagefind-body', html)
                self.assertEqual('assets/stylesheets/support.css?' in html, src == 'tools/support.md')
                self.assertEqual('assets/stylesheets/study.css?' in html, src == 'tools/study.md')
                self.assertEqual('assets/stylesheets/calendar-export.css?' in html,
                                 src in ['tools/timetable.md', 'school-calendar/index.md'])
                self.assertEqual('assets/stylesheets/shelves.css?' in html, src == 'site-guide/main-campus/library-shelves.md')
                self.assertEqual('calculator.css?' in html, src.endswith('/zongce-calculator.md'))
                grades = src in ['tools/targets.md', 'green-book/scholarship/zongce-calculator.md']
                self.assertEqual('grade-import.css?' in html, grades)
                self.assertEqual('data-grade-dialog' in html, grades)
                self.assertEqual('community.css?' in html, kind in ['community', 'updates'])
                self.assertEqual('ujn-contributors.css?' in html, kind == 'community')
                self.assertIn('<h1>原始标题</h1><p>原始正文</p>', html)
                self.assertNotIn('<script', html)

    def test_section_links_respect_deployment_subpath(self):
        self.assertIn('href="/ujn-guide/phone-book/"', self.render('phone-book/colleges.md'))
        for path in ['tools/library.md', 'green-book/scholarship/zongce-calculator.md']:
            self.assertIn('href="/ujn-guide/tools/"', self.render(path))

    def test_unknown_and_404_pages_have_reading_fallback(self):
        self.assertIn('data-page-kind="reading"', self.render('unknown.md'))
        self.assertIn('data-page-kind="reading"', self.render(''))

    def test_home_has_one_search_trigger_and_five_primary_destinations(self):
        home = (ROOT / 'docs/index.md').read_text(encoding='utf-8')
        tree = LexborHTMLParser(home)
        self.assertEqual(len(tree.css('button[data-ujn-search][aria-controls="ujn-search"]')), 1)
        self.assertFalse(tree.css('input'))
        links = tree.css('.ujn-home-shortcuts a')
        self.assertEqual([link.text(strip=True) for link in links],
                         ['查资料', '算综测', '找电话', '找地点', '看校历'])
        self.assertEqual([link.attrs["href"] for link in links], [
            'tools/library/', 'green-book/scholarship/zongce-calculator/',
            'phone-book/', 'site-guide/', 'school-calendar/',
        ])
        self.assertEqual(len(tree.css('.ujn-service-list > a, .ujn-service-list > button')), 4)
        self.assertTrue(tree.css_first('a[href="campus-life/getting-started/"]'))
        self.assertTrue(tree.css_first('a[href="changelog/"]'))
        self.assertTrue(tree.css_first('.ujn-home-about [data-ujn-modal="donate"]'))
        self.assertTrue(tree.css_first('.ujn-service-list [data-ujn-modal="flea"]'))
        self.assertIn('hide: [navigation, toc]', home)

    def test_tour_has_one_static_link_per_entry_and_no_embedded_scene(self):
        origin = "https://3d.济大资料.cc/"
        for name in ["index.md", "site-guide/index.md", "site-guide/main-campus/index.md",
                     "site-guide/main-campus/teaching-10.md", "campus-life/getting-started.md"]:
            with self.subTest(page=name):
                source = (ROOT / "docs" / name).read_text(encoding="utf-8")
                tree = LexborHTMLParser(markdown(source, extensions=[
                    "attr_list", "pymdownx.superfences", "pymdownx.tabbed", "pymdownx.details",
                ]))
                self.assertEqual(source.count(origin), 1)
                links = tree.css(f'a[href="{origin}"]')
                self.assertEqual(len(links), 1)
                self.assertEqual(links[0].attrs["target"], "_blank")
                self.assertEqual(set(links[0].attrs["rel"].split()), {"noopener", "noreferrer"})
                self.assertIn("新标签页", links[0].attrs.get("aria-label", links[0].text()))
                if name == "campus-life/getting-started.md":
                    self.assertNotIn(origin, source.split('=== "舜耕校区"')[1])
                if name == "site-guide/main-campus/teaching-10.md":
                    self.assertIn("圆形小地图", links[0].parent.text())
                    self.assertIn("十教楼层", links[0].parent.text())

    def test_home_updates_are_limited_and_text_only(self):
        log = ('<li data-change-item>incomplete</li>'
               '<li data-change-item data-maintenance><time datetime="2026-10-05"></time><p>构建</p></li>') + ''.join(
            f'<li data-change-item><time datetime="2026-10-0{day}"></time>'
            f'<div><p>第{day}条 &amp; &lt;示例&gt;</p></div></li>' for day in range(1, 5)
        )
        result = recent_updates(log)
        self.assertEqual(result.count('<time '), 3)
        self.assertIn('第1条 &amp; &lt;示例&gt;', result)
        self.assertNotIn('构建', result)
        self.assertNotIn('第4条', result)
        self.assertEqual(recent_updates(''), '')

    def test_home_changes_only_forward_relative_site_links(self):
        def item(url):
            return ('<li data-change-item><time datetime="2026-12-26"></time><p>查成绩</p>'
                    f'<span class="ujn-change__scope"><a href="{url}">成绩规划</a></span></li>')

        block = recent_updates(item('../tools/targets/') + item('../../private/') + item('https://example.com/'))
        tree = LexborHTMLParser(block)
        self.assertEqual([a.attrs['href'] for a in tree.css('a')], ['tools/targets/'])
        self.assertIn('查看成绩规划', tree.css_first('a').text())
        self.assertEqual(len(tree.css('li')), 3)

    def test_home_links_to_update_history_itself_when_it_is_the_subject(self):
        source = ('<li data-change-item><time datetime="2026-12-27"></time>'
                  '<p>最近更新 &amp; 按月筛选</p></li>')
        tree = LexborHTMLParser(recent_updates(source))
        self.assertEqual(tree.css_first('a[href="changelog/"]').text(), '最近更新 & 按月筛选')
        self.assertNotIn('<a ', recent_updates(source.replace('最近更新', '其他页面')))

    def test_home_showcase_is_semantic_static_and_not_a_duplicate_menu(self):
        home = (ROOT / 'docs/index.md').read_text(encoding='utf-8')
        self.assertEqual(home.count('<h1 '), 1)
        self.assertIn('aria-labelledby="ujn-home-title"', home)
        self.assertIn('ujn-home-campus', home)
        scene = LexborHTMLParser(home)
        self.assertIsNotNone(scene.css_first('.ujn-home-scene > a.field-map[href="site-guide/map/"]'))
        picture = scene.css_first('[data-home-scene] .edition-image')
        self.assertEqual(picture.attrs['href'], 'site-guide/main-campus/library/')
        self.assertIsNotNone(picture.css_first('noscript img[srcset][sizes]'))
        self.assertEqual(picture.css_first('img').attrs['loading'], 'lazy')
        self.assertEqual(picture.css_first('img').attrs['alt'], '主校区图书馆')
        self.assertTrue(picture.css_first('img').attrs['src'].endswith('campus-edition-library.webp'))
        self.assertEqual(len(scene.css('.ujn-quick-section [data-quick-edit]')), 1)
        self.assertEqual(len(scene.css('.ujn-home-front [data-ujn-search]')), 1)
        self.assertEqual(len(scene.css('.ujn-home-front [data-home-agenda]')), 1)
        self.assertLess(home.index('data-ujn-modal="flea"'), home.index('class="ujn-home-about"'))
        self.assertEqual(home.count('data-ujn-modal='), 2)
        self.assertNotIn('<script', home)
        self.assertNotIn('<iframe', home)

    def test_font_subset_covers_script_rendered_modal_copy(self):
        from scripts.site.build_heading_font import page_text
        self.assertTrue(set('腾讯频道二维码长按保存识别闲置流转') <= set(page_text()))

    def test_home_showcase_reflows_and_respects_reduced_motion(self):
        css = (ROOT / 'docs/assets/stylesheets/home.css').read_text(encoding='utf-8')
        self.assertIn('assets/stylesheets/home.css?v=', self.render('index.md'))
        self.assertNotIn('assets/stylesheets/home.css', self.render('tools/timetable.md'))
        self.assertIn('assets/stylesheets/timetable.css?v=', self.render('tools/timetable.md'))
        self.assertIn('max-width: 740px', css)
        self.assertIn('prefers-reduced-motion: reduce', css)
        self.assertIn('transition: none;', css.split('@media (prefers-reduced-motion: reduce)')[1])
        self.assertIn('grid-template-columns: minmax(0, 1fr)', css)
        self.assertIn('grid-template-columns: repeat(8, minmax(0, 1fr))', css)
        self.assertIn('grid-template-columns: repeat(4, minmax(0,1fr))', css)
        self.assertNotIn('backdrop-filter', css)

    def test_motion_and_mobile_styles_are_present(self):
        css = (ROOT / 'docs/assets/stylesheets/experience.css').read_text(encoding='utf-8')
        self.assertIn('prefers-reduced-motion: reduce', css)
        self.assertIn('max-width: 600px', css)
        self.assertIn('overflow-x: auto', css)
        self.assertNotIn('@import', css)
        # Theme variables live on body; tokens defined only on :root freeze light colors.
        self.assertIn(':root, [data-md-color-scheme]', css)
        self.assertIn('--ujn-ui-font: system-ui', css)

    def test_all_pages_share_chrome_while_reading_width_stays_comfortable(self):
        css = (ROOT / 'docs/assets/stylesheets/experience.css').read_text(encoding='utf-8')
        self.assertIn('.md-grid { max-width: min(64rem, 94%); }', css)
        self.assertNotIn('body:has(.ujn-page--home) .md-grid', css)
        self.assertIn('@media (min-width: 76.25em)', css)
        self.assertIn('.ujn-page--home { max-width: none;', css)
        home = (ROOT / 'docs/assets/stylesheets/home.css').read_text(encoding='utf-8')
        self.assertIn('object-fit: cover;', home)
        self.assertIn('--scene-height: clamp(', home)
        self.assertIn('.ujn-home-scene .ujn-home-campus', home)
        self.assertIn('student-life.webp', home)
        self.assertIn('viewBox="0 0 860 360"', (ROOT / 'docs/assets/images/campus-library.svg').read_text(encoding='utf-8'))
        self.assertIn('.ujn-page--reading { max-width: 78ch;', css)
        self.assertNotIn('.ujn-home-hero::before', home)
        self.assertIn('.md-main { background: var(--ujn-page-bg); }', css)
        self.assertNotIn('body:has(.ujn-page--home) .md-main { background:', css)

    def test_useful_sidebar_navigation_is_retained_and_single_anchor_is_compacted(self):
        css = (ROOT / 'docs/assets/stylesheets/experience.css').read_text(encoding='utf-8')
        self.assertIn('.md-sidebar--primary:not(:has(.md-nav__item--active.md-nav__item--nested))', css)
        self.assertIn('.md-sidebar--secondary:not(:has(.md-nav__list .md-nav__list)):not(:has(.md-nav__item ~ .md-nav__item))', css)
        # These overrides are inside the desktop query; never hide the phone drawer.
        desktop = css.split('@media (min-width: 76.25em) {', 1)[1].split('@media (max-width: 76.234375em)', 1)[0]
        self.assertIn('.md-sidebar--primary:not(', desktop)
        self.assertIn('.md-sidebar--secondary:not(', desktop)

    def test_internal_pages_share_a_panel_but_mobile_stays_edge_to_edge(self):
        css = (ROOT / 'docs/assets/stylesheets/experience.css').read_text(encoding='utf-8')
        self.assertIn('.md-content__inner:has(.ujn-page:not(.ujn-page--home))', css)
        self.assertIn('border-radius: var(--ujn-edge); background: var(--ujn-surface)', css)
        self.assertIn('padding: .16rem 0 .5rem; border: 0; border-radius: 0; background: transparent;', css)
        self.assertNotIn('transition: width', css)
        self.assertNotIn('transition: max-width', css)

    def test_table_rows_fill_frame_without_disabling_mobile_scroll(self):
        import re
        css = (ROOT / 'docs/assets/stylesheets/experience.css').read_text(encoding='utf-8')
        rule = re.search(r'\.ujn-page table:not\(\[class\]\)\s*\{([^}]+)\}', css).group(1)
        # A full-width inline-block only stretches the border, not the table grid.
        self.assertRegex(rule, r'display:\s*table\s*;')
        self.assertRegex(rule, r'width:\s*100%\s*;')
        self.assertNotIn('table-layout: fixed', rule)
        self.assertIn('overflow-x: auto', css)
        self.assertIn('.ujn-page--directory table:not([class]) { min-width: 0; }', css)

    def test_selected_options_use_system_highlight_in_forced_colors(self):
        import re
        css = (ROOT / 'docs/assets/stylesheets/experience.css').read_text(encoding='utf-8')
        # The system text backplate can obscure both the label and the checkmark.
        rule = re.search(
            r'@media\s*\(forced-colors:\s*active\)\s*\{[^{}]*option:checked'
            r'[^{}]*\[aria-selected=true\][^{}]*\{([^}]+)\}', css
        )
        self.assertIsNotNone(rule)
        self.assertIn('forced-color-adjust: none', rule.group(1))
        self.assertIn('color: HighlightText', rule.group(1))
        self.assertIn('background: Highlight', rule.group(1))

    def test_scrollbar_remains_native_and_follows_theme(self):
        css = (ROOT / 'docs/assets/stylesheets/experience.css').read_text(encoding='utf-8')
        self.assertIn('html:has(body[data-md-color-scheme="slate"])', css)
        self.assertIn('scrollbar-gutter: stable', css)
        self.assertIn('scrollbar-width: thin', css)
        self.assertIn('scrollbar-color: var(--ujn-scroll-thumb) var(--ujn-scroll-track)', css)
        self.assertIn('html::-webkit-scrollbar-thumb', css)
        self.assertIn('width: 10px; height: 10px;', css)
        self.assertIn('border-radius: 999px', css)
        self.assertIn('@media (forced-colors: active)', css)
        self.assertIn('background: CanvasText; border-color: Canvas', css)
        self.assertNotIn('scrollbar-width: none', css)

    def test_calendar_and_life_children_have_visible_parent_navigation(self):
        for src in ['school-calendar/index.md', 'clubs/index.md', 'hometown-groups/index.md']:
            self.assertIn('href="/ujn-guide/campus-life/"', self.render(src))
        calendar = (ROOT / 'docs/school-calendar/index.md').read_text(encoding='utf-8')
        self.assertIn('返回校园生活', calendar)
        self.assertNotIn('hide: [navigation]', calendar)

    def test_missing_page_has_working_navigation_not_a_dead_end(self):
        env = Environment(loader=DictLoader({
            'error': (ROOT / 'overrides/404.html').read_text(encoding='utf-8'),
            'main.html': '{% block content %}{% endblock %}',
        }))
        env.filters['url'] = lambda path: '/ujn-guide/' + path
        html = env.get_template('error').render()
        self.assertIn('data-page-kind="error"', html)
        self.assertNotIn('data-pagefind-body', html)
        self.assertIn('href="/ujn-guide/"', html)
        self.assertIn('href="/ujn-guide/site-guide/"', html)

    def test_hometown_has_calendar_style_parent_navigation(self):
        content = (ROOT / 'docs/hometown-groups/index.md').read_text(encoding='utf-8')
        self.assertNotIn('hide: [navigation]', content)
        self.assertIn('[← 返回校园生活](../campus-life/index.md){ .md-button .ujn-parent-return }', content)
        self.assertLess(content.index('ujn-parent-return'), content.index('!!! info'))

if __name__ == '__main__':
    unittest.main()
