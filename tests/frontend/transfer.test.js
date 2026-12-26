import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const source = readFileSync('docs/green-book/major-transfer/guide.md', 'utf8');
const guide = '/ujn-guide/green-book/major-transfer/guide/';
const get = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const visible = () => all('[data-categories]:not([hidden]) strong').map(el => el.textContent);
const input = () => get('[data-transfer-controls] input');
const fill = (value, composing = false) => {
  input().value = value;
  input().dispatchEvent(new InputEvent('input', { isComposing: composing }));
};

function snapshot() {
  document.body.innerHTML = '<div class="ujn-page"><h2 id="plans">按专业查方案</h2>' + source + '</div>';
  function school(name, majors) {
    const rows = majors.map(([title, group]) =>
      '<div data-categories="' + group + '"><strong>' + title + '</strong></div>');
    return '<details class="ujn-transfer-school"><summary>' + name + '</summary><a data-school="' +
      name + '">学院方案</a>' + rows.join('') + '</details>';
  }
  get('.ujn-transfer-groups').innerHTML = [
    school('信息科学与工程学院', [['计算机科学与技术', '计算机类'], ['网络工程', '计算机类']]),
    school('政法学院', [['法学', '法学'], ['行政管理', '公共管理类']]),
    school('示例学院', [['物理学（师范类）', '物理学类'], ['生物制药（非师范类）', '制药类']]),
    school('新学院', []),
  ].join('');
  return get('[data-transfer-finder]');
}

describe('按专业查看历年转入方案', () => {
  beforeEach(() => {
    vi.resetModules();
    history.replaceState({}, '', guide);
    HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    document.body.replaceChildren();
    delete HTMLElement.prototype.scrollIntoView;
    vi.unstubAllGlobals();
    history.replaceState({}, '', '/');
  });
  it('按简称、学院和大类查找，师范与非师范、法学与政法学院分别处理', async () => {
    const { mount } = await import('../../docs/javascripts/transfer.js');
    const root = snapshot();
    mount(root);
    mount(root);
    expect(get('[role=status]').textContent).toBe('4 个学院 · 6 个专业方向');
    expect(all('details[open]')).toHaveLength(0);
    get('.ujn-finder__picks button').click();
    expect(visible()).toEqual(['计算机科学与技术', '网络工程']);
    expect(get('.ujn-finder__picks button').getAttribute('aria-pressed')).toBe('true');
    fill('信息学院 计科');
    expect(visible()).toEqual(['计算机科学与技术']);
    fill('师范');
    expect(visible()).toEqual(['物理学（师范类）']);
    fill('法学');
    expect(visible()).toEqual(['法学']);
    fill('新学院');
    expect(visible()).toEqual([]);
    expect(get('details[open] summary').textContent).toBe('新学院');
    fill('查不到');
    expect(get('[role=status]').textContent).toContain('没有匹配项');
    get('[data-transfer-clear]').click();
    expect(input().value).toBe('');
    expect(document.activeElement).toBe(input());
    expect(all('details[open]')).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('不打断拼音输入，回车聚焦学院，离开再回来保留本次查找或展开的学院', async () => {
    const { mount } = await import('../../docs/javascripts/transfer.js');
    mount(snapshot());
    get('details').open = true;
    get('details').dispatchEvent(new Event('toggle'));
    fill('网工');
    fill('法学', true);
    expect(visible()).toEqual(['网络工程']);
    input().dispatchEvent(new Event('compositionend'));
    expect(visible()).toEqual(['法学']);
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(document.activeElement).toBe(get('details[open] summary'));
    mount(snapshot());
    expect(input().value).toBe('法学');
    expect(visible()).toEqual(['法学']);
    get('[data-transfer-clear]').click();
    expect(all('details[open]')).toEqual([get('details')]);
  });
  it('从历年方案带回专业名，也能从当前页再次使用全站搜索', async () => {
    const { historyLinks, mount } = await import('../../docs/javascripts/transfer.js');
    document.body.innerHTML = '<a href="../guide/#plans" data-history-link="计算机科学与技术">查历年方案</a>';
    historyLinks(document.body);
    const link = get('a');
    expect(decodeURIComponent(link.hash)).toBe('#find=计算机科学与技术');
    history.replaceState({}, '', link.href);
    mount(snapshot());
    expect(input().value).toBe('计算机科学与技术');
    expect(visible()).toEqual(['计算机科学与技术']);
    expect(location.hash).toBe('#plans');
    history.replaceState({}, '', guide + '?via=guide#find=' + encodeURIComponent('网工'));
    window.dispatchEvent(new Event('ujn-fragment'));
    expect(visible()).toEqual(['网络工程']);
    expect(location.search).toBe('?via=guide');
    expect(location.hash).toBe('#plans');
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledTimes(2);
  });
});
