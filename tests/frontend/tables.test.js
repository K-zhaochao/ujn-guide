import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mountTables } from '../../ui/src/main.js';
import { readTable } from '../../ui/src/tables.js';
import { release, releaseDetached } from '../../ui/src/runtime.js';

function table(headers, rows) {
  const content = values => '<tr><td>' + values.join('</td><td>') + '</td></tr>';
  return '<div class="md-typeset__scrollwrap"><div class="md-typeset__table">' +
    '<table><thead><tr><th>' + headers.join('</th><th>') + '</th></tr></thead><tbody>' +
    rows.map(content).join('') + '</tbody></table></div></div>';
}
const grades = table(['五分制', '对应绩点', '五级制', '对应绩点'],
  [['A+', '5.0', '优秀', '4.5'], ['A', '4.5', '—', '—'], ['D/F', '0', '不及格', '0']]);
const awards = table(['级别', '名称', '时间', '文件'], [
  ['Ⅰ', '国家奖学金', '10 月', '<a href="../policy/">申请</a>'],
  ['Ⅱ', '省政府奖学金', '10月', '<a href="../province/">查看</a>'],
  ['Ⅲ', '优秀团员', '4月', '<a id="league" href="../league/">团员推荐</a>'],
]);
const get = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const click = async selector => { get(selector).click(); await nextTick(); };
function page(content, width = 360) {
  document.body.innerHTML = '<article class="ujn-page ujn-page--reading"><h2>荣誉评选</h2>' + content + '</article>';
  const article = get('article');
  Object.defineProperty(article, 'clientWidth', { value: width });
  return article;
}
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  sessionStorage.clear();
  localStorage.clear();
  vi.restoreAllMocks();
  delete HTMLElement.prototype.scrollIntoView;
  history.replaceState({}, '', '/');
});

describe('表格阅读', () => {
  it('仅处理普通宽表，保留申请表、交互控件和跨行/空表头的原始排版', () => {
    for (const value of [
      awards.replace('<th>级别', '<th>'), awards.replace('<td>', '<td rowspan="1">'),
      awards.replace('10 月', '<input>'), awards.replace('时间', '名称'),
      table(['部门', '姓名', '学号', '意见'], Array(3).fill(['', '', '', ''])),
      awards.replace('<table>', '<table class="custom">'), table(['甲', '乙'], [[1, 2], [3, 4], [5, 6]]),
    ]) {
      page(value);
      expect(readTable(get('table'))).toBeUndefined();
    }
  });

  it('按相邻列区分同名绩点列，保留 0 分，切回全部后恢复每个单元格', async () => {
    const root = page(grades);
    const original = all('td');
    await mountTables(root);
    expect(get('table').dataset.tableView).toBe('grades');
    await click('.table-grades button:last-child');
    expect(all('tbody tr:not([data-cell-away]) td:not([data-cell-away])').map(node => node.textContent))
      .toEqual(['优秀', '4.5', '不及格', '0']);
    await click('.table-grades button:first-child');
    expect(all('[data-cell-away]').length).toBe(0);
    all('td').forEach((node, i) => expect(node).toBe(original[i]));
  });

  it('手机列表与原表共用实际节点和链接，过滤支持多个词、全角数字以及罗马数字精确匹配', async () => {
    const root = page(awards);
    const original = get('table').outerHTML;
    const link = get('a');
    const handler = vi.fn(e => e.preventDefault());
    link.addEventListener('click', handler);
    await mountTables(root);
    await mountTables(root);
    expect(all('[data-campus-component=TableReader]')).toHaveLength(1);
    expect(get('table').dataset.tableView).toBe('list');
    expect(get('[data-row-title]').textContent).toBe('国家奖学金');
    await click('.table-toolbar > button');
    const type = async text => {
      get('input').value = text;
      get('input').dispatchEvent(new Event('input'));
      await nextTick();
    };
    await type('Ⅰ 奖学金 １０月');
    expect(all('tr[data-cell-away]')).toHaveLength(2);
    expect(get('a')).toBe(link);
    link.click();
    expect(handler).toHaveBeenCalledOnce();
    await click('.table-view button:last-child');
    expect(get('table').dataset.tableView).toBe('grid');
    await type('找不到的奖项');
    expect(get('.table-query').textContent).toContain('没有符合条件');
    await click('.table-query button');
    expect(all('[data-cell-away]')).toHaveLength(0);
    await type('国家');
    HTMLElement.prototype.scrollIntoView = vi.fn();
    history.replaceState({}, '', '#league');
    window.dispatchEvent(new Event('ujn-fragment'));
    await nextTick();
    expect(all('[data-cell-away]')).toHaveLength(0);
    release(get('[data-campus-component=TableReader]'));
    expect(get('table').outerHTML).toBe(original);
  });

  it('输入法确认时不移动焦点，第一次回车只聚焦匹配的链接', async () => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
    await mountTables(page(awards));
    await click('.table-toolbar > button');
    const input = get('input');
    input.focus();
    input.value = '团员';
    input.dispatchEvent(new Event('input'));
    await nextTick();
    const enter = isComposing => input.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true, isComposing,
    }));
    expect(enter(true)).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(enter(false)).toBe(false);
    expect(document.activeElement).toBe(get('#league'));
  });

  it('站内即时跳转只在内存记住过滤词，后退时恢复同页的两张表，普通访问不复用', async () => {
    history.replaceState({}, '', '/honors/');
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const content = awards + grades;
    await mountTables(page(content));
    await click('.table-toolbar > button');
    get('input').value = '国家';
    get('input').dispatchEvent(new Event('input'));
    await click('.table-grades button:last-child');
    get('table a').addEventListener('click', event => event.preventDefault());
    await click('table a');
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
    expect(location.pathname).toBe('/honors/');
    history.pushState({}, '', '/policy/');
    await mountTables(page(awards));
    expect(get('input')).toBeNull();
    history.replaceState({}, '', '/honors/');
    window.dispatchEvent(new Event('popstate'));
    await mountTables(page(content));
    expect(get('input').value).toBe('国家');
    expect(get('.table-grades button:last-child').getAttribute('aria-pressed')).toBe('true');
    await mountTables(page(content));
    expect(get('input')).toBeNull();
  });

  it('只有整页跳转才写入会话，另开标签和外站不保存，禁用存储时导航仍可用', async () => {
    history.replaceState({}, '', '/awards/');
    const root = page(awards);
    await mountTables(root);
    await click('.table-toolbar > button');
    get('input').value = '奖学金';
    get('input').dispatchEvent(new Event('input'));
    const link = get('table a');
    link.addEventListener('click', event => event.preventDefault());
    async function leave() {
      await click('table a');
      window.dispatchEvent(new Event('pagehide'));
    }
    link.target = '_blank';
    await leave();
    expect(sessionStorage.length).toBe(0);
    link.target = '';
    link.href = 'https://example.org/';
    await leave();
    expect(sessionStorage.length).toBe(0);
    link.href = '/policy/';
    await leave();
    expect(sessionStorage.length).toBe(1);
    expect(sessionStorage.getItem(sessionStorage.key(0))).toContain('奖学金');
    expect(localStorage.length).toBe(0);
    expect(location.href).not.toContain(encodeURIComponent('奖学金'));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('禁用存储'); });
    await leave();
  });

  it('科创奖励的续行可以按赛事和赛道一起筛选，不覆盖政策原表中的空白', async () => {
    const pairs = table(['赛事名称', '细分赛道', '特等奖', '一等奖'], [
      ['挑战杯', '主体赛', '20', '16'], ['', '黑科技', '2.5', '2'], ['创业计划竞赛', '专项赛', '2', '0.75'],
    ]);
    const root = page(pairs);
    const original = get('table').outerHTML;
    await mountTables(root);
    await click('.table-toolbar > button');
    get('input').value = '挑战杯 黑科技';
    get('input').dispatchEvent(new Event('input'));
    await nextTick();
    expect(all('tbody tr:not([data-cell-away])')).toHaveLength(1);
    const first = get('tbody tr:not([data-cell-away]) td');
    expect(first.textContent).toBe('');
    expect(first.dataset.continued).toBe('挑战杯');
    release(get('[data-campus-component=TableReader]'));
    expect(get('table').outerHTML).toBe(original);
  });

  it('推免附件区分两档分值，按类别和论文筛选续行，保留原表、空白和分数', async () => {
    const rows = table(['空'], [
      ['5', '专利', '—', '3', '—'], ['6', '收录论文', '顶级论文', '5', '—'],
      ['', '', '高水平论文', '2.5', '—'], ['', '', '核心期刊论文', '1', '—'],
    ]);
    const root = page(rows.replace('<table><thead><tr><th>空</th></tr>',
      '<table data-recommendation><thead><tr><th rowspan="2">序号</th><th rowspan="2">类别</th>' +
      '<th rowspan="2">细分项</th><th colspan="2" scope="colgroup">附加分值标准（分）</th></tr>' +
      '<tr><th>一类</th><th>二类</th></tr>'));
    const original = get('table').outerHTML;
    await mountTables(root);
    expect(get('table').dataset.tableView).toBe('list');
    expect(get('.table-toolbar').textContent).toContain('共 4 条');
    await click('.table-toolbar > button');
    get('input').value = '收录 高水平';
    get('input').dispatchEvent(new Event('input'));
    await nextTick();
    expect(all('tbody tr:not([data-cell-away])')).toHaveLength(1);
    const cells = all('tbody tr:not([data-cell-away]) td');
    expect(cells.map(el => el.textContent)).toEqual(['', '', '高水平论文', '2.5', '—']);
    expect(cells.map(el => el.dataset.cellLabel)).toEqual(['序号', '类别', '细分项', '一类（分）', '二类（分）']);
    expect(cells[0].dataset.continued).toBe('6');
    expect(cells[1].dataset.continued).toBe('收录论文');
    await click('.table-view button:last-child');
    expect(get('th[scope=colgroup]').textContent).toBe('附加分值标准（分）');
    release(get('[data-campus-component=TableReader]'));
    expect(get('table').outerHTML).toBe(original);
  });

  it('同一篇长文里的各张表可以分别切换，桌面默认保留原表', async () => {
    await mountTables(page(awards + '<h2>绩点</h2>' + grades, 900));
    expect(all('table').map(table => table.dataset.tableView)).toEqual(['grid', 'grades']);
    expect(all('table').map(table => table.getAttribute('aria-label'))).toEqual(['荣誉评选表格', '绩点表格']);
    await click('.table-view button:first-child');
    expect(all('table').map(table => table.dataset.tableView)).toEqual(['list', 'grades']);
  });
});
