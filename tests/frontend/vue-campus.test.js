import { readFileSync, existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mountAgenda, mountCatalog, mountGuide, mountShell, mountShortcuts } from '../../ui/src/main.js';
import { enhance, releaseDetached } from '../../ui/src/runtime.js';
import { destinations } from '../../ui/src/navigation.js';
import { attach as attachMenu, menuData } from '../../ui/src/drawer.js';
import * as quick from '../../docs/javascripts/quick-access.js?v=20261229-1';
import * as calendar from '../../docs/javascripts/calendar.js?v=20261229-5';
import { records } from '../../docs/javascripts/personal.js?v=20261226-1';

const source = readFileSync('docs/index.md', 'utf8');
const get = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const click = async selector => { get(selector).click(); await nextTick(); };
function home() {
  document.body.innerHTML = '<div class="ujn-page">' + source.slice(source.indexOf('<h1')) + '</div>';
  return get('.ujn-page');
}
beforeEach(() => {
  vi.stubGlobal('UJN_SITE_ROOT', '/ujn-guide/');
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  document.dispatchEvent(new Event('visibilitychange'));
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Vue 组件与静态正文共存', () => {
  it('移动菜单从原结构提取栏目、无独立页面的分组和本页锚点，关闭后重置', async () => {
    document.body.innerHTML = `
      <input type="checkbox" id="__drawer"><nav class="md-nav--primary">
        <label><a class="md-logo" title="校园通" href="/ujn-guide/"></a></label>
        <ul class="md-nav__list"><li>
          <div class="md-nav__container"><a href="/places/"><span class="md-ellipsis"><span class="ujn-ornament">🏫</span> 主校区</span></a></div>
          <nav><ul><li><label>教学楼</label><nav><ul><li>
            <a href="/library/">图书馆</a>
            <nav class="md-nav--secondary"><ul><li><a href="#book">找书</a></li></ul></nav>
          </li></ul></nav></li></ul></nav>
        </li></ul></nav>`;
    const root = get('nav');
    const drawer = get('input');
    const links = all('.md-nav__list a');
    const { all: pages, entries } = menuData(root);
    expect(entries.filter(row => row.title === '全部服务')).toHaveLength(1);
    expect(pages.filter(row => row.title === '我的课表')).toHaveLength(1);
    expect(entries[0].title).toBe('主校区');
    expect(entries[0].children[0].title).toBe('教学楼');
    for (const link of links) expect(pages.some(row => row.href === link.href)).toBe(true);
    attachMenu(root, drawer);
    attachMenu(root, drawer);
    expect(all('[data-menu-body]')).toHaveLength(1);
    drawer.click();
    expect(get('.menu-tools')).toBeNull();
    await click('[data-menu-expand]');
    expect(get('[data-menu-expand]')).toBeNull();
    expect(get('.menu-heading').textContent).toContain('教学楼');
    expect(get('.menu-tree a').textContent).toBe('图书馆');
    expect(get('.menu-tree a[href$="#book"]').textContent).toBe('找书');
    await click('[data-menu-back]');
    expect(document.activeElement).toBe(get('[data-menu-expand]'));
    const input = get('.menu-find input');
    input.value = '主校区 找书';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(get('.menu-tree a').hash).toBe('#book');
    drawer.click();
    await nextTick();
    expect(get('.menu-tree a').pathname).toBe('/places/');
    expect(all('.md-nav__list a')).toEqual(links);
  });

  it('培养方案仅留总览，当前页的二级标题由正文目录提供，完整学院和章节仍可搜', async () => {
    document.body.innerHTML = `
      <input type="checkbox"><nav class="md-nav--primary">
        <label><a class="md-logo" title="校园通" href="/"></a></label>
        <ul class="md-nav__list"><li><a href="/green-book/">绿皮书</a><nav><ul>
          <li><label>培养方案</label><nav><ul>
            <li><a href="/programs/">培养方案总览</a></li><li><a href="/programs/math/">数学科学学院</a></li>
          </ul></nav></li>
          <li><a href="/score/" class="md-nav__link--active">成绩规则</a>
            <nav><ul><li><a href="/score/#grade">绩点</a></li></ul></nav>
          </li>
        </ul></nav></li></ul></nav>`;
    const drawer = get('input');
    attachMenu(get('nav'), drawer);
    drawer.click();
    await click('[data-menu-expand]');
    expect(all('.menu-tree a').map(a => a.textContent)).toEqual(['培养方案总览', '成绩规则']);
    const input = get('.menu-find input');
    for (const [query, href] of [['数学科学学院', '/programs/math/'], ['绩点', '/score/#grade']]) {
      input.value = query;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await nextTick();
      expect(get('.menu-tree a').href).toContain(href);
    }
  });

  it('快捷目标都有真实页面，保留部署前缀和一级导航，回访不会重复挂载', async () => {
    for (const [, path] of Object.values(destinations).flat()) {
      const route = path.split('#')[0].replace(/\/$/, '');
      expect(existsSync('docs/' + route + '.md') || existsSync('docs/' + route + '/index.md'), path).toBe(true);
    }
    document.body.innerHTML = '<header class="md-header"><nav class="md-tabs"><div class="md-grid">' +
      '<li class="md-tabs__item md-tabs__item--active"><a class="md-tabs__link" href="/ujn-guide/">首页</a></li>' +
      '</div></nav></header><div class="ujn-page"><p id="original">原文</p></div>';
    const original = get('#original');
    const saved = { bindPage: vi.fn() };
    mountShell(get('.ujn-page'), saved, { records });
    mountShell(get('.ujn-page'), saved, { records });
    expect(all('.md-tabs__link')).toHaveLength(1);
    expect(get('.md-tabs__link').getAttribute('aria-current')).toBe('page');
    const link = get('.md-tabs__link');
    expect(link.pathname).toBe('/ujn-guide/');
    expect(link.hasAttribute('aria-haspopup')).toBe(false);
    expect(link.hasAttribute('aria-keyshortcuts')).toBe(false);
    link.focus();
    link.parentElement.dispatchEvent(new MouseEvent('pointerenter', { bubbles: true }));
    expect(link.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))).toBe(true);
    await nextTick();
    expect(get('.campus-flyout')).toBeNull();
    expect(document.activeElement).toBe(get('.md-tabs__link'));
    expect(get('#original')).toBe(original);
  });

  it('子组件启动失败时原链接及监听器仍可用，脱离页面后不挂载', () => {
    document.body.innerHTML = '<nav><a href="#a">原链接</a></nav>';
    const root = get('nav');
    const listener = vi.fn();
    get('a').addEventListener('click', listener);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(enhance(root, { render() { throw new Error('test'); } })).toBe(false);
    get('a').click();
    expect(listener).toHaveBeenCalledOnce();
    root.remove();
    expect(enhance(root, { render() { return 'new'; } })).toBe(false);
  });

  it('首页沿用原服务、颜色图标和旧设置，跨标签页同步，取消不覆盖', async () => {
    const page = home();
    localStorage.setItem(quick.choices.name, JSON.stringify(['seat', 'bogus', 'plan', 'seat']));
    expect(await mountShortcuts(page, quick)).toBe(true);
    expect(all('.ujn-home-quick a')).toHaveLength(8);
    expect(get('.ujn-home-quick a').rel).toBe('noopener noreferrer');
    expect(get('.ujn-home-quick use').getAttribute('xlink:href')).toContain('/ujn-guide/assets/images/services.svg#seat');
    expect(get('.ujn-home-quick a[data-quick=all]')).not.toBeNull();
    await click('[data-quick-edit]');
    await vi.waitFor(() => expect(get('.quick-editor[open]')).not.toBeNull());
    expect(all('.quick-library button')).toHaveLength(quick.entries.size - 7);
    await click('.quick-library [data-quick=offline]');
    await click('.quick-actions [data-close]');
    expect(quick.selection()[0]).toBe('seat');
    localStorage.removeItem(quick.choices.name);
    window.dispatchEvent(new StorageEvent('storage', { key: quick.choices.name }));
    await nextTick();
    expect(get('.ujn-home-quick a').dataset.quick).toBe('library');
  });

  it('校园指南切换使用原始链接和插图', async () => {
    const page = home();
    const before = all('.ujn-home-services a');
    expect(await mountGuide(page, get('.ujn-services-nav'))).toBe(true);
    await click('[aria-controls=ujn-study]');
    expect(get('#ujn-study').hidden).toBe(false);
    expect(get('#ujn-common').hidden).toBe(true);
    await click('[aria-controls=ujn-common]');
    expect(all('.ujn-home-services a')).toEqual(before);
    expect(all('.ujn-service-list .ujn-guide-cover[aria-hidden=true]')).toHaveLength(4);
  });

  it('按北京时间显示多项安排，切换日期收起列表，跨日跟随今天', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T08:42:00+08:00'));
    const page = home();
    const term = get('[data-ujn-today]');
    Object.assign(term.dataset, { termStart: '2026-09-07', termWeeks: 20, termExams: 19 });
    localStorage.setItem('ujn:/:timetable-v1', JSON.stringify(['复习', '讨论'].map((title, i) => ({
      title, id: 'task' + i, kind: 'task', place: '', start: i ? '10:15' : '08:00', end: i ? '12:00' : '09:45',
      repeat: 'once', date: '2026-12-28',
    }))));
    await mountAgenda(page, term, calendar);
    expect(get('.ujn-agenda-countdown').textContent).toBe('还剩 63 分钟');
    expect(get('.field-map').getAttribute('href')).toBe('site-guide/map/');
    expect(get('.summary-text strong').textContent).toContain('复习');
    expect(get('#agenda-all').hidden).toBe(true);
    expect(get('.ujn-agenda-countdown .field-number').textContent).toBe('63');
    vi.advanceTimersByTime(60000);
    await nextTick();
    expect(get('.ujn-agenda-countdown').textContent).toBe('还剩 62 分钟');
    expect(all('.ujn-agenda-countdown .field-number')).toHaveLength(1);
    const arrow = async key => {
      get('.ujn-agenda-strip [aria-pressed=true]').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await nextTick();
    };
    await arrow('ArrowLeft');
    expect(get('[data-add-event]').hash).toBe('#new-2026-12-28');
    await arrow('ArrowRight');
    expect(get('[data-add-event]').hash).toBe('#new-2026-12-29');
    expect(document.activeElement).toBe(get('.ujn-agenda-strip [aria-pressed=true]'));
    await arrow('ArrowLeft');
    await click('.agenda-more');
    expect(get('#agenda-all').hidden).toBe(false);
    expect(all('#agenda-all li')).toHaveLength(2);
    await click('.ujn-agenda-strip button:nth-child(3)');
    expect(get('.agenda-more')).toBeNull();
    expect(get('[data-add-event]').hash).toBe('#new-2026-12-30');
    vi.setSystemTime(new Date('2026-12-29T00:00:10+08:00'));
    window.dispatchEvent(new Event('pageshow'));
    await nextTick();
    expect(get('[data-add-event]').hash).toBe('#new-2026-12-29');
  });

  it('可筛选被即时导航改成完整地址的分组，结果仍使用原始节点和外链属性', async () => {
    document.body.innerHTML = '<div class="ujn-page"><nav><a href="https://example.org/tools/#campus">校园生活</a></nav>' +
      '<div class="ujn-browse"><ul><li><a href="./targets/"><strong>成绩规划</strong></a></li></ul></div>' +
      '<h2 id="campus">分类</h2><ul><li><a href="https://seat.ujn.edu.cn/" target="_blank" rel="noopener noreferrer">图书馆约座</a></li></ul></div>';
    const original = all('li a');
    await mountCatalog(get('.ujn-page'), get('nav'));
    await click('[data-category=campus]');
    expect(get('.ujn-browse').hasAttribute('data-service-hidden')).toBe(true);
    await click('[data-category=""]');
    for (const [query, index] of [['预约 座位', 1], ['ＧＰＡ', 0]]) {
      const input = get('.service-catalog input');
      input.value = query;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await nextTick();
      expect(all('li:not([data-service-hidden]) a')).toEqual([original[index]]);
    }
    expect(all('li a')).toEqual(original);
    expect(original[1].rel).toBe('noopener noreferrer');
  });
});
