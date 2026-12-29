import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h } from 'vue';
import { listMemory } from '../../ui/src/list-memory.js';
import { directoryURL, followReturn, returnLink } from '../../ui/src/return-link.js';

const site = location.origin + '/ujn-guide/';
const link = (text, path) => ({ text, href: site + path });
const home = link('首页', '');
const campus = [home, link('地点通', 'site-guide/'), link('主校区', 'site-guide/main-campus/')];
const current = 'site-guide/main-campus/teaching-10/';
const initial = location.href;
function entries(...paths) {
  const rows = paths.map((path, index) => ({ url: new URL(path, site).href, key: 'entry' + index, index }));
  history.replaceState({}, '', rows.at(-1).url);
  return { currentEntry: rows.at(-1), entries: () => rows, traverseTo: vi.fn(() => ({ committed: Promise.resolve() })) };
}
beforeEach(() => {
  vi.stubGlobal('UJN_SITE_ROOT', '/ujn-guide/');
  history.replaceState({}, '', site + current);
});
afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState({}, '', initial);
});

describe('返回列表', () => {
  it('旧校区和电话分类可在子目录部署下选中原栏目，地点详情和科室行仍指向正文', () => {
    expect(directoryURL(site + 'phone-book/colleges/')).toBe(site + 'phone-book/#colleges');
    expect(directoryURL(site + 'site-guide/main-campus/')).toBe(site + 'site-guide/#main-campus');
    for (const path of [current, 'phone-book/colleges/#office-123', 'site-guide/map/#main', 'tools/']) {
      expect(directoryURL(site + path)).toBe(site + path);
    }
    expect(returnLink(campus, null)).toEqual(link('地点通', 'site-guide/#main-campus'));
    history.replaceState({}, '', site + 'phone-book/colleges/#office-123');
    expect(returnLink([home, link('电话大全', 'phone-book/')], null)).toEqual(link('电话大全', 'phone-book/#colleges'));
  });

  it('列表、地图、详情、页内章节只需一次返回，不能误退到外站或无关的栏目', () => {
    const nav = entries('site-guide/', 'site-guide/map/#main-t10', current, current + '#room-302');
    expect(returnLink(campus, nav)).toEqual({ ...campus[1], key: 'entry0' });
    const deep = returnLink(campus, entries('site-guide/map/#main-t10', current));
    expect(deep).toEqual({ ...link('校区地图', 'site-guide/map/'), key: 'entry0' });
    for (const path of ['https://example.com/', '/another-site/site-guide/', 'rules/', 'tools/']) {
      expect(returnLink(campus, entries('site-guide/', path, current))).toEqual(link('地点通', 'site-guide/#main-campus'));
    }
    expect(returnLink([home], entries('site-guide/', 'phone-book/'))).toBeUndefined();
  });

  it('阅读附件优先回原指南，直接打开详情走确定上级', () => {
    const p = 'rules/teaching/student-status/';
    const links = [home, link('规章制度', 'rules/'), link('学籍管理', p)];
    expect(returnLink(links, entries('rules/', p + '#one', 'rules/appendix/a/'))).toEqual({ ...links[2], key: 'entry1' });
    expect(returnLink(links, entries('rules/appendix/a/'))).toEqual(links[2]);
  });

  it('只拦截普通左键点击匹配的返回入口，保留打开新标签等浏览器默认操作', () => {
    const nav = entries('site-guide/', current);
    vi.stubGlobal('navigation', nav);
    const target = returnLink(campus);
    const event = { button: 0, currentTarget: campus[1], preventDefault: vi.fn(), stopPropagation: vi.fn() };
    for (const override of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { altKey: true }, { shiftKey: true },
      { currentTarget: home }, { defaultPrevented: true }]) followReturn({ ...event, ...override }, target);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(nav.traverseTo).not.toHaveBeenCalled();
    followReturn(event, target);
    expect(nav.traverseTo).toHaveBeenCalledWith('entry0');
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  it('内嵌浏览器可从清单进入地点、地图与详情，再按明确的栏目链接返回', () => {
    vi.stubGlobal('navigation', undefined);
    const card = document.body.appendChild(document.createElement('article'));
    const open = (path, back = false) => {
      const a = card.appendChild(document.createElement('a'));
      a.href = site + path;
      a.toggleAttribute('data-list-return', back);
      a.onclick = event => event.preventDefault();
      a.click();
      history.pushState({}, '', a.href);
      a.remove();
    };
    const start = 'campus-life/getting-started/';
    history.replaceState({}, '', site + start);
    const app = createApp({
      setup() {
        listMemory(card, 'arrival', () => ({ pending: true }));
        return () => h('div');
      },
    });
    app.mount(card);
    open('site-guide/#main-campus-food');
    app.unmount();
    try {
      expect(returnLink([home])).toEqual(link('新生指南', start));
      open('site-guide/map/#main-t10');
      open(current);
      expect(returnLink(campus)).toEqual(campus[1]);
      open('site-guide/', true);
      expect(returnLink([home])).toEqual(link('新生指南', start));
      open(start, true);
      expect(returnLink([home])).toBeUndefined();
    } finally {
      card.remove();
    }
  });
});
