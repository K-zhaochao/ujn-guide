import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mountClubs } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';
import * as api from '../../docs/javascripts/clubs.js';
import { shortcuts } from '../../docs/javascripts/campus-index.js';

const center = '中心校区';
const east = '舜耕校区';
const row = (name, serial, pairs = [[center, '兴趣爱好类']]) => ({
  name: '济南大学' + name, id: 'club-' + String(serial).padStart(12, '0'),
  entries: pairs.map(([campus, group], n) => ({
    campus, group, anchor: 'entry-' + String(100 * serial + n).padStart(12, '0'),
  })),
});
const rows = [
  row('耕耘创业者协会', 0, [[center, '志愿服务类'], [east, '科技创新类']]),
  row('图书馆志愿者协会', 1, [[center, '兴趣爱好类'], [center, '校级学生组织']]),
  row('乐在羽毛球协会', 2), row('炫羽羽毛球协会', 3, [[east, '兴趣爱好类']]),
  row('幻坊动漫社', 4), row('学生会', 5, [[center, '校级学生组织']]),
  row('Say Hi外语协会', 6),
];
const get = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const click = async selector => { get(selector).click(); await nextTick(); };
const type = async query => {
  get('input').value = query;
  get('input').dispatchEvent(new Event('input'));
  await nextTick();
  await nextTick();
};

afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  history.replaceState({}, '', '/');
  delete HTMLElement.prototype.scrollIntoView;
  vi.unstubAllGlobals();
});

describe('社团检索', () => {
  it('同名记录按同一校区和类别相交，不混合不同条目', () => {
    expect(api.match(rows, { query: '耕耘' })[0].entries).toHaveLength(2);
    expect(api.match(rows, { group: '志愿服务类', campus: east })).toHaveLength(0);
    expect(api.match(rows, { query: '耕耘', campus: center })[0].entries).toEqual([rows[0].entries[0]]);
    expect(api.match(rows, { query: '图书馆志愿者', group: '校级学生组织' })[0].entries).toHaveLength(1);
    expect(rows[0].entries).toHaveLength(2);
  });

  it('处理主校区、东校区、社团简称、英文空格和全角输入', () => {
    for (const [query, serial] of [['主校区羽毛球社', 2], ['舜耕 羽毛球', 3], ['东校区科创社团', 0],
      ['二次元', 4], ['济南大学学生会', 5], ['Ｓａｙ Ｈｉ', 6]]) {
      expect(api.match(rows, { query }).map(item => item.id), query).toEqual([rows[serial].id]);
    }
    expect(api.match(rows, { query: '羽毛球社团' })).toHaveLength(2);
    expect(api.match(rows, { query: '桌游' })).toEqual([]);
    expect(api.introduction('ＦＴＦ 桌游社').url).toMatch(/clubs\/societies\/ftf-board-game\/$/);
  });

  it('全站搜索区分活动介绍、政策、具体名称和多个结果，临时缺失的索引可重试', async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true, json: async () => rows });
    vi.stubGlobal('fetch', fetch);
    expect((await shortcuts('桌游'))[0].url).toMatch(/clubs\/societies\/ftf-board-game\/$/);
    expect((await shortcuts('可以加几个社团'))[0].url).toMatch(/rules\/other\/student-organizations\/#members$/);
    expect((await shortcuts('社团会费'))[0].url).toMatch(/rules\/other\/student-organizations\/#fees$/);
    expect(fetch).not.toHaveBeenCalled();
    await expect(api.directory()).rejects.toThrow('无法读取社团目录');
    expect((await shortcuts('舜耕羽毛球社'))[0].url).toContain('clubs/#' + rows[3].id);
    expect(decodeURIComponent((await shortcuts('羽毛球'))[0].url)).toContain('clubs/#find=羽毛球');
    expect(fetch.mock.calls.map(([url]) => new URL(url).pathname.split('/').slice(-2))).toEqual([
      ['clubs', 'finder.json'], ['clubs', 'finder.json'],
    ]);
  });

  it('Vue 使用原汇总的真实地址和现有收藏，恢复深链接后可以清除条件', async () => {
    document.body.innerHTML = '<section><a data-club-archive href="/ujn-guide/clubs/appendix/archive/">原汇总</a>' +
      '<div data-club-finder></div></section>';
    HTMLElement.prototype.scrollIntoView = vi.fn();
    const saved = { collection: { read: () => [] }, toggle: vi.fn() };
    const host = get('[data-club-finder]');
    const current = { ...api, directory: async () => rows };
    expect(await mountClubs(get('section'), host, current, saved)).toBe(true);
    await type('舜耕 羽毛球');
    expect(all('.club-matches > li')).toHaveLength(1);
    expect(get('.club-matches a').hash).toBe('#' + rows[3].entries[0].anchor);
    await click('.club-bookmark');
    expect(saved.toggle).toHaveBeenCalledWith({ title: rows[3].name + ' · 社团与组织', path: 'clubs/#' + rows[3].id });
    history.replaceState({}, '', '/clubs/#' + rows[1].id);
    window.dispatchEvent(new Event('ujn-fragment'));
    await nextTick();
    expect(get('input').value).toBe('图书馆志愿者协会');
    expect(all('.club-matches a')).toHaveLength(2);
    await type('桌游');
    expect(location.hash).toBe('');
    expect(get('.club-intro').textContent).toContain('FTF');
    await click('.club-empty button');
    expect(all('.club-matches > li')).toHaveLength(7);
    expect(get('[data-club-archive]').pathname).toBe('/ujn-guide/clubs/appendix/archive/');
  });
});
