import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findShelves, mount, roomShortcuts } from '../../docs/javascripts/shelves.js?v=20261226-3';
import { shortcuts } from '../../docs/javascripts/campus-index.js';

const markup = readFileSync('docs/site-guide/main-campus/library-shelves.md', 'utf8');
const get = selector => document.querySelector(selector);
const visible = () => [...document.querySelectorAll('[data-shelf]:not([hidden])')].map(x => x.dataset.shelf);
const input = () => get('[data-shelf-query]');
function type(value) {
  input().value = value;
  input().dispatchEvent(new Event('input'));
}
function address(hash = '') {
  history.replaceState({}, '', '/site-guide/main-campus/library-shelves/' + hash);
}
function data() {
  return [...document.querySelectorAll('article[data-shelf]')].map(node => ({
    number: node.dataset.shelf, label: node.querySelector('h2').textContent, title: node.querySelector('p').textContent,
    codes: node.dataset.codes.split(' ').filter(Boolean), words: node.dataset.words.split(' '),
  }));
}
const search = term => findShelves(data(), term).map(room => room.number);

beforeEach(() => {
  document.body.innerHTML = markup;
  address();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => data() }));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  history.replaceState({}, '', '/');
  document.body.replaceChildren();
  delete Element.prototype.scrollIntoView;
  vi.unstubAllGlobals();
});

describe('主校区图书馆找书', () => {
  it('索书号仅按最前面的分类匹配，识别全角、大小写和小数点', () => {
    for (const [value, number] of [
      ['ＴＰ３１２．８／Ｌ１２', '501'], ['索书号 i247.5/45', '607'], ['I109', '507'],
      ['H319.4', '507'], ['TP312.8PY/23', '501'], ['TU241-2', '301'], ['O13', '701'],
      ['F832', '407'], ['TH-3', '601'], ['TN01', '401'], ['图书馆 803 室', '803'],
    ]) expect(search(value), value).toEqual([number]);
    for (const query of ['I9', 'TR123', 'TPU', 'ZZ9', 'W12', '前缀TP312', '6012', '123', '0', '']) {
      expect(search(query), query).toEqual([]);
    }
  });

  it('跨楼层类别列出全部候选，楼层、方向与常用学科可缩小范围', () => {
    expect(search('I')).toEqual(['507', '607']);
    expect(search('T').sort()).toEqual(['301', '401', '501', '601']);
    expect(search('文学')).toEqual(['507', '607']);
    expect(search('经济学的书在哪')).toEqual(['407']);
    expect(search('图书馆高数')).toEqual(['701']);
    expect(search('自习室')).toEqual(['803', '801']);
    expect(search('2层')).toEqual(['213', '215', '212']);
    expect(search('四楼东')).toEqual(['401', '402']);
    expect(search('五楼西')).toEqual(['507']);
  });

  it('快捷搜索只读站内固定索引，不泄露索书号或拦截图书馆约座和校区名称', async () => {
    expect(await roomShortcuts('图书馆')).toEqual([]);
    expect(await roomShortcuts('图书馆电话')).toEqual([]);
    expect((await shortcuts('图书馆约座'))[0]).toMatchObject({ external: true, url: 'https://seat.ujn.edu.cn/' });
    expect((await shortcuts('图书馆找书'))[0].url).toMatch(/\/library-shelves\/$/);
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockResolvedValueOnce({ ok: false });
    await expect(roomShortcuts('I247.5')).rejects.toThrow(/索引/);
    const [result] = await shortcuts('TP312.8/ABC');
    expect(result.url).toMatch(/library-shelves\/#shelf-501$/);
    expect(result.title).toContain('5 楼东');
    expect((await shortcuts('经济学的书在哪'))[0].url).toMatch(/#shelf-407$/);
    expect((await shortcuts('索书号 H31'))[0].url).toMatch(/#shelf-507$/);
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [url] of fetch.mock.calls) expect(String(url)).toMatch(/library-shelves\/rooms\.json$/);
  });

  it('本页筛选完全基于正文，片段只保留公开房号，支持输入法、清空和无结果', () => {
    const root = get('[data-ujn-shelves]');
    mount(root);
    mount(root);
    expect(visible()).toHaveLength(16);
    input().dispatchEvent(new Event('compositionstart'));
    type('高数');
    expect(visible()).toHaveLength(16);
    input().dispatchEvent(new Event('compositionend'));
    expect(visible()).toEqual(['701']);
    expect(location.hash).toBe('#shelf-701');
    type('TP312/秘密');
    expect(get('[data-shelf-empty]').hidden).toBe(false);
    expect(visible()).toHaveLength(0);
    expect(location.hash).toBe('');
    get('[data-shelf-reset]').click();
    expect(document.activeElement).toBe(input());
    type('TP312/ABC');
    expect(get('[aria-current=location]').dataset.shelf).toBe('501');
    expect(location.hash).toBe('#shelf-501');
    expect(location.href).not.toContain('ABC');
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
    expect(document.activeElement).toBe(input());
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(document.activeElement).toBe(get('#shelf-501'));
    input().focus();
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(input().value).toBe('');
    expect(visible()).toHaveLength(16);
    get('.shelf-chips button:nth-child(2)').click();
    expect(visible()).toEqual(['507', '607']);
    expect(location.hash).toBe('');
    get('.shelf-chips button:nth-child(2)').click();
    expect(visible()).toHaveLength(16);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('从搜索或收藏直达房间，在页内切换时清除旧筛选', () => {
    address('#shelf-607');
    mount(get('[data-ujn-shelves]'));
    expect(visible()).toEqual(['607']);
    expect(input().value).toBe('607');
    type('小说');
    address('#shelf-213');
    window.dispatchEvent(new Event('ujn-fragment'));
    expect(input().value).toBe('213');
    expect(get('[aria-current=location]').dataset.shelf).toBe('213');
    get('[data-shelf-clear]').click();
    expect(visible()).toHaveLength(16);
    expect(location.hash).toBe('');
    expect(fetch).not.toHaveBeenCalled();
  });
});
