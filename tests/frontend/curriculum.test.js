import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findPrograms } from '../../docs/javascripts/curriculum.js';

const source = readFileSync('docs/green-book/academic/curriculum.md', 'utf8');
const docs = ['下载 DOCX 198 KB'];
const list = [
  { name: '计算机科学与技术', school: '信息学院', code: '080901', degree: '工学学士', credits: '168 学分',
    url: 'info/#major-080901', courses: '离散数学、数据结构、操作系统。', files: docs },
  { name: '计算机科学与技术（拔尖人才培养实验班）', school: '信息学院', code: '080901',
    url: 'info/#major-080901-honors', courses: '高等数学、数据结构、计算机网络。', files: docs },
  { name: '特殊教育（师范类）', school: '教育学院', code: '040108', url: 'edu/#major-040108', files: docs },
  { name: '特殊教育（专本贯通 3+2）', school: '教育学院', credits: '本科阶段 56.5 学分',
    url: 'edu/#major-040108-bridge', files: docs },
  { name: '生物制药（非师范类）', school: '生物学院', url: 'bio/#major-01', files: docs },
  { name: '物理学（中外合作办学）', school: '示例学院', url: 'exam/#major-42', files: docs },
  { name: '数据结构', school: '示例学院', url: 'exam/#major-19', files: docs },
  { name: '全校合集', school: '示例学院', collection: true, url: 'exam/#all', files: docs },
];

describe('专业、方向和核心课程检索', () => {
  it('保留专业代码中的前导零，容忍全角字符和组合关键字', () => {
    expect(findPrograms(list, '０８０９０１')).toHaveLength(2);
    expect(findPrograms(list, '计科 拔尖').map(hit => hit.item)).toEqual([list[1]]);
    expect(findPrograms(list, '计科拔尖班').map(hit => hit.item)).toEqual([list[1]]);
    expect(findPrograms(list, '特教（师范）').map(hit => hit.item)).toEqual([list[2]]);
    expect(findPrograms(list, '特教 ３＋２')[0].item).toBe(list[3]);
    expect(findPrograms(list, '教育学院', '专本贯通')[0].item).toBe(list[3]);
    expect(findPrograms(list, '计科', '中外合作')).toHaveLength(0);
    expect(findPrograms(list, '信息学院 计算机网络')[0].matchedCourse).toBe('计算机网络');
  });
  it('同名专业排在课程命中之前，师范筛选排除非师范，合集独立展示', () => {
    const hits = findPrograms(list, '数据结构');
    expect(hits[0].item).toBe(list[6]);
    expect(hits[1].matchedCourse).toBe('数据结构');
    expect(findPrograms(list, '师范').map(hit => hit.item)).toEqual([list[2]]);
    expect(findPrograms(list, '', '师范类').map(hit => hit.item)).toEqual([list[2]]);
    expect(findPrograms(list, '非师范')[0].item).toBe(list[4]);
    expect(findPrograms(list, '', '合集').map(hit => hit.item)).toEqual([list[7]]);
  });
});

describe('培养方案查询与对比', () => {
  const get = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const fill = (value, composing = false) => {
    const input = get('input');
    input.value = value;
    input.dispatchEvent(new InputEvent('input', { isComposing: composing }));
  };
  const rows = () => all('.ujn-program-result');
  const snapshot = () => {
    document.body.innerHTML = source;
    get('[data-program-browse]').innerHTML = '<a href="info/"><strong>信息学院</strong></a>';
    return get('[data-program-search]');
  };
  const send = data => ({ ok: true, json: async () => data });
  beforeEach(() => {
    vi.resetModules();
    window.history.replaceState({}, '', '/');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(send(list)));
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    document.body.replaceChildren();
    delete HTMLElement.prototype.scrollIntoView;
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });
  it('重复挂载和即时导航只请求一次摘要，输入法组词期间保留上次结果', async () => {
    const { mount } = await import('../../docs/javascripts/curriculum.js');
    const node = snapshot();
    await mount(node);
    await mount(node);
    expect(get('[data-program-browse] small').textContent).toBe('2 个专业与方向');
    expect(get('[data-program-browse]').hidden).toBe(false);
    fill('计科');
    expect(rows()).toHaveLength(2);
    fill('特', true);
    expect(rows()[0].textContent).toContain('计算机');
    get('input').dispatchEvent(new Event('compositionend'));
    expect(rows()[0].textContent).toContain('特殊教育');
    await mount(snapshot());
    expect(get('input').value).toBe('特');
    expect(fetch).toHaveBeenCalledOnce();
    expect(String(fetch.mock.calls[0][0])).toMatch(/curriculum\/programs\.json$/);
    get('[data-program-reset]').click();
    expect(get('[data-program-results]').hidden).toBe(true);
    get('[data-program-reset]').click();
    expect(rows()).toHaveLength(list.length);
    expect(rows().at(-1).querySelector('button')).toBeNull();
  });
  it('两次不同检索后可对比，支持移除和键盘定位，缺失项明确标示', async () => {
    const { mount } = await import('../../docs/javascripts/curriculum.js');
    await mount(snapshot());
    fill('计科');
    get('.ujn-program-result button').click();
    fill('特教');
    rows()[1].querySelector('button').click();
    const table = get('.ujn-program-table');
    expect(table.textContent).toContain('本科阶段 56.5 学分');
    expect(table.textContent).toContain('离散数学');
    expect(table.textContent).toContain('见原件');
    expect(get('.ujn-program-result button').disabled).toBe(true);
    table.querySelector('button').click();
    expect(get('.ujn-program-table')).toBeNull();
    get('.ujn-program-first button').click();
    expect(document.activeElement).toBe(get('input'));
    get('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(document.activeElement.href).toMatch(/edu\/#major-040108$/);
  });
  it('强制校验站内路径，错误时保留学院列表并可重试，不解析文件里的 HTML', async () => {
    const { mount } = await import('../../docs/javascripts/curriculum.js');
    fetch.mockResolvedValueOnce(send([{ ...list[0], url: 'https://elsewhere.example/' }]));
    fetch.mockResolvedValueOnce(send([{ ...list[0], name: '<img src=x>实验专业' }]));
    await mount(snapshot());
    expect(get('[data-program-browse]').hidden).toBe(false);
    expect(get('[data-program-retry]').hidden).toBe(false);
    await get('[data-program-retry]').onclick();
    fill('实验');
    expect(rows()).toHaveLength(1);
    expect(get('.ujn-program-result img')).toBeNull();
    expect(get('.ujn-program-result').textContent).toContain('<img src=x>');
    fill('不存在');
    expect(get('[role=status]').textContent).toContain('没有匹配');
    get('[data-program-clear]').click();
    expect(get('[data-program-browse]').hidden).toBe(false);
  });
  it('全站搜索为少量匹配给出直达链接，多条命中可带词进入专业查询', async () => {
    const { mount, programShortcuts } = await import('../../docs/javascripts/curriculum.js');
    const short = await programShortcuts('计科培养方案');
    expect(short).toHaveLength(2);
    expect(short[0].url).toMatch(/\/info\/#major-080901$/);
    const full = await programShortcuts('学院培养方案');
    expect(full[0].url).toContain('#find=');
    window.history.replaceState({}, '', '/' + new URL(full[0].url).hash);
    await mount(snapshot());
    expect(get('input').value).toBe('学院');
    expect(location.hash).toBe('');
    expect(rows()).toHaveLength(list.length);
    get('.ujn-program-result button').click();
    get('.ujn-finder__picks button').click();
    window.history.replaceState({}, '', '/#find=' + encodeURIComponent('代码'));
    window.dispatchEvent(new Event('ujn-fragment'));
    expect(get('input').value).toBe('代码');
    expect(get('.ujn-program-first').textContent).toContain('计算机科学与技术');
    expect(get('.ujn-finder__picks button').getAttribute('aria-pressed')).toBe('false');
    expect(location.hash).toBe('');
  });
});
