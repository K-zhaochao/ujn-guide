import { afterEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import { mountUpdates } from '../../ui/src/main.js';
import { release, releaseDetached } from '../../ui/src/runtime.js';

const entries = [
  ['2026-12-27', '安装三猫站标', '离线使用'],
  ['2026-12-27', '检查构建', '校历', true],
  ['2026-12-07', '双校区实景', '地点通'],
  ['2026-11-01', '月历显示课表', '校历'],
  ['2026-10-15', '更新校门位置', '地点通'],
  ['2026-10-01', '补充选课说明', '新生指南'],
];
const get = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const shown = () => all('[data-change-item]:not([hidden]) p').map(node => node.textContent);
const search = () => get('.updates-query input');
const selector = () => get('.updates-query select');
const jump = () => get('#ujn-changelog-page');
const status = () => get('.updates-count [role=status]');
const click = async selector => { get(selector).click(); await nextTick(); };
const type = async (field, value) => {
  field.value = value;
  field.dispatchEvent(new Event(field.type === 'select-one' ? 'change' : 'input', { bubbles: true }));
  await nextTick();
};
const key = async (key, isComposing = false) => {
  search().dispatchEvent(new KeyboardEvent('keydown', { key, isComposing, cancelable: true, bubbles: true }));
  await nextTick();
};
function setup(rows = entries) {
  document.body.innerHTML = '<article class="ujn-page"><section id="ujn-changelog" data-page-size="2">' +
    '<ol class="ujn-changelog__list">' + rows.map(([date, title, label, maintenance], i) =>
      '<li data-change-item' + (maintenance ? ' data-maintenance' : '') + '>' +
      '<time datetime="' + date + '">' + date + '</time><p>' + title + '</p>' +
      '<a href="/guide/' + i + '/">' + label + '</a></li>').join('') +
    '</ol><nav data-change-pagination hidden></nav></section></article>';
  return [get('article'), get('section')];
}
afterEach(() => {
  sessionStorage.clear();
  document.body.replaceChildren();
  releaseDetached();
});

describe('最近更新的 Vue 增强', () => {
  it('复用所有原始条目和链接，重复进入只挂载一次，卸载后能阅读完整记录', async () => {
    const args = setup();
    const records = all('[data-change-item], a');
    expect(await mountUpdates(...args)).toBe(true);
    expect(await mountUpdates(...args)).toBe(false);
    expect(all('.updates-filter')).toHaveLength(1);
    expect(shown()).toEqual(['安装三猫站标', '双校区实景']);
    await click('.ujn-change-filter button:last-child');
    expect(shown()).toEqual(['安装三猫站标', '检查构建']);
    await click('.updates-pages > button:last-of-type');
    expect(shown()).toEqual(['双校区实景', '月历显示课表']);
    expect(document.activeElement).toBe(status());
    await click('.ujn-change-filter button:first-child');
    expect(jump().value).toBe('1');
    release(get('[data-campus-component=UpdateHistory]'));
    expect(get('nav').hidden).toBe(true);
    expect(get('nav button')).toBeNull();
    expect(shown()).toHaveLength(entries.length);
    const restored = all('[data-change-item], a');
    expect(records.every((node, index) => node === restored[index])).toBe(true);
  });

  it('按日期、页面名称和多个词检索，兼容全角数字与中文日期', async () => {
    await mountUpdates(...setup());
    expect(all('select option').map(node => node.value)).toEqual(['', '2026-12', '2026-11', '2026-10']);
    expect(get('option[value="2026-12"]').textContent).toBe('2026年12月');
    for (const date of ['２０２６／１２／７', '2026年12月07日', '2026-12-07', '2026.12.7']) {
      await type(search(), date + ' 地点 实景');
      expect(shown()).toEqual(['双校区实景']);
      expect(get('nav').hidden).toBe(true);
    }
    await type(search(), '地点通');
    expect(shown()).toEqual(['双校区实景', '更新校门位置']);
    await type(selector(), '2026-10');
    expect(shown()).toEqual(['更新校门位置']);
    await type(search(), '课表');
    expect(shown()).toHaveLength(0);
    expect(status().textContent).toContain('没有匹配');
    await click('.updates-count button');
    expect(selector().value).toBe('');
    expect(search().value).toBe('');
    expect(document.activeElement).toBe(search());
  });

  it('区分维护记录和无结果，输入法确认不抢焦点，退出检索不丢失范围', async () => {
    await mountUpdates(...setup());
    search().focus();
    await type(search(), '检查构建');
    expect(shown()).toHaveLength(0);
    expect(status().textContent).toContain('1 条维护记录');
    await key('Enter', true);
    await key('Escape', true);
    expect(document.activeElement).toBe(search());
    expect(search().value).toBe('检查构建');
    await key('Enter');
    expect(document.activeElement).toBe(status());
    await click('.ujn-change-filter button:last-child');
    expect(shown()).toEqual(['检查构建']);
    await key('Escape');
    expect(shown()).toEqual(['安装三猫站标', '检查构建']);
    expect(document.activeElement).toBe(search());
  });

  it('检验整数页码，清除错误，定位到最后一条并返回', async () => {
    await mountUpdates(...setup());
    const submit = () => click('.updates-pages form button');
    for (const input of ['', '0', '1.2', '4', '-1', '2e0', '9007199254740993']) {
      await type(jump(), input);
      await submit();
      expect(jump().getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(jump());
      expect(get('[role=alert]').textContent).toContain('1～3');
      expect(shown()[0]).toBe('安装三猫站标');
    }
    await type(jump(), ' 03 ');
    expect(get('[role=alert]').hidden).toBe(true);
    await submit();
    expect(shown()).toEqual(['补充选课说明']);
    expect(jump().value).toBe('3');
    expect(get('.updates-pages > button:last-of-type').disabled).toBe(true);
    await click('.updates-pages > button:first-child');
    expect(jump().value).toBe('2');
    await type(search(), '校门');
    expect(jump().value).toBe('1');
    expect(get('nav').hidden).toBe(true);
  });

  it('整页离开时仅暂存公开记录位置，不记录输入原文，未命中的词不保存', async () => {
    await mountUpdates(...setup());
    await type(search(), '双校区 实景');
    const target = get('[data-change-item]:not([hidden]) a');
    target.addEventListener('click', event => event.preventDefault());
    target.click();
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    expect(sessionStorage.length).toBe(1);
    const saved = JSON.parse(sessionStorage.getItem(sessionStorage.key(0))).data.history;
    expect(saved).toMatchObject({ stamp: '2026-12-07', fromEnd: 4, page: 1 });
    expect(saved.ranges).toMatch(/^\d+:3 \d+:2$/);
    expect(saved).not.toHaveProperty('query');
    expect(JSON.stringify([localStorage, sessionStorage, location.href])).not.toMatch(/双校区|实景/);
    sessionStorage.clear();
    await type(search(), '不在公开记录里的内容');
    target.click();
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    expect(sessionStorage.length).toBe(0);
  });

  it('只有维护记录时仍可查看，空列表或导航离开时不接管', async () => {
    await mountUpdates(...setup([entries[1]]));
    expect(shown()).toEqual(['检查构建']);
    expect(get('.ujn-change-filter')).toBeNull();
    expect(get('nav').hidden).toBe(true);
    expect(await mountUpdates(...setup([]))).toBe(false);
    const pending = mountUpdates(...setup());
    document.body.replaceChildren();
    expect(await pending).toBe(false);
  });
});
