import { readFileSync } from 'node:fs';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { gradeSummary, parseGrades } from '../../docs/javascripts/grade-data.js?v=20261226-5';
import { openGrades } from '../../docs/javascripts/grade-import.js';
import { mount } from '../../docs/javascripts/targets.js';
import { shortcuts } from '../../docs/javascripts/campus-index.js';

const grades = '课程名,绩点,学分,学期\n大学英语,3.5,2,2026 春\n统计学,4.2,3,2026 秋';
const shifts = '课程代码,课程名,绩点,学分,学期,考试性质\n' +
  'abc,英语,2.2,2,秋,正常\nDEF,数学,4.1,3,秋,正常\nABC,英语 I,3.9,2,春,重修\nC,游泳,,1,春,正常';

describe('成绩单的计入范围与精度', () => {
  it('识别乱序表头和制表符，只保留课程信息，不读取百分制成绩或无关的学号', () => {
    const data = parseGrades('\uFEFF某学院课程明细\r\n姓名\t学号\t学年\t学期\t课程名称\t成绩\t学分\t绩点\t学分绩点\r\n' +
      '同学甲\tP001\t2025-2026\t2\t数据结构\t88\t３.５\t４.３\t15.05');
    expect(data).toHaveLength(1);
    expect(data[0].term).toBe('2025-2026 学年 · 第 2 学期');
    expect(JSON.stringify(data)).not.toMatch(/同学甲|P001|15\.05/);
    expect(gradeSummary(data)).toEqual({ count: 1, credits: 3.5, gpa: 4.3, display: 4.3, flagged: 0 });
  });

  it('读取带引号的 CSV、半学分和零绩点，允许只提供数值两列', () => {
    const data = parseGrades('课程名,学分,绩点\n"课程A, ""练习""",.5,0\n课程B,1,5');
    expect(data[0].title).toBe('课程A, "练习"');
    expect(gradeSummary(data)).toMatchObject({ credits: 1.5, gpa: 3.3333, display: 3.33 });
    expect(gradeSummary(parseGrades('Credits,Grade Point\n0.25,0'))).toMatchObject({ gpa: 0, display: 0 });
  });

  it('两位和四位都从原始加权和舍入，避免多次舍入虚增', () => {
    const data = parseGrades('学分,绩点\n1,3.4949\n1,3.4950');
    expect(gradeSummary(data)).toMatchObject({ gpa: 3.495, display: 3.49 });
    expect(gradeSummary(parseGrades('学分,绩点\n.1,3.495'))).toMatchObject({ display: 3.5 });
    const rows = parseGrades('学分,绩点\n' + '100,5\n'.repeat(500));
    expect(gradeSummary(rows)).toMatchObject({ gpa: 5, credits: 50000, count: 500 });
  });

  it('疑似重复、重修或异常数据默认不计入，用户可选择有效行，缺值行始终排除', () => {
    const data = parseGrades(shifts);
    expect(data.map(row => row.selected)).toEqual([false, true, false, false]);
    expect(data[0].repeat).toBe(true);
    expect(data[2].retake).toBe(true);
    expect(data[3].issue).toContain('绩点');
    expect(gradeSummary(data)).toMatchObject({ count: 1, flagged: 3, gpa: 4.1 });
    data[2].selected = data[3].selected = true;
    expect(gradeSummary(data)).toMatchObject({ count: 2, credits: 5, gpa: 4.02 });
  });

  it('跨学期同名、不同代码、补考和汇总行也须核对', () => {
    const data = parseGrades('课号,课程,学分,绩点,是否补考\nA,大学英语,1,4,否\nB,大学英语,1,3,否\nC,物理,2,1,是\n,合计,4,2.25,');
    expect(data[1].repeat).toBe(true);
    expect(data[2].retake).toBe(true);
    expect(data[3].issue).toContain('汇总');
    expect(gradeSummary(data)).toEqual({ count: 0, credits: 0, flagged: 4, gpa: null, display: null });
  });

  it('对不可信的列、数据规模和格式提供明确提示，绝不按百分制或乘积猜绩点', () => {
    expect(() => parseGrades('学分,学分绩点\n3,4')).toThrow('乘积');
    expect(() => parseGrades('学分,成绩\n3,94')).toThrow('不能用百分制');
    expect(() => parseGrades('学分,绩点,GPA\n3,4,5')).toThrow('多个');
    expect(() => parseGrades('学分,绩点\n3,"4')).toThrow('引号');
    expect(() => parseGrades('学分,绩点\n' + '1,3\n'.repeat(501))).toThrow('500');
    expect(() => parseGrades('学分,绩点')).toThrow('没有读取到');
    expect(() => parseGrades('学分,绩点\n' + ','.repeat(67))).toThrow('列数');
    expect(() => parseGrades('课程,学分,绩点\n' + '学'.repeat(101) + ',1,4')).toThrow('过长');
    expect(() => parseGrades('3,5')).toThrow('表头');
    const rows = parseGrades('学分,绩点\n0,5\n1,4.11111\n1,90\n1e2,1\n-3,0\n102,3\n2,=1+2');
    expect(gradeSummary(rows)).toMatchObject({ count: 0, flagged: 7 });
  });

  it('常用关键词直达成绩单按钮，保留原有目标绩点入口', async () => {
    for (const q of ['成绩单', '绩点计算器', '加权 GPA']) {
      expect((await shortcuts(q))[0].url).toContain('/tools/targets/#grade-sheet');
    }
    expect((await shortcuts('目标GPA'))[0].url).toContain('/tools/targets/#gpa');
  });
});

const template = readFileSync('overrides/partials/grade-import.html', 'utf8');
const targetPage = readFileSync('docs/tools/targets.md', 'utf8');
const get = selector => document.querySelector(selector);
const field = name => get('[data-grade-' + name + ']');
const click = name => field(name).click();
const enter = (name, value, event = 'input') => {
  field(name).value = value;
  field(name).dispatchEvent(new Event(event, { bubbles: true }));
};
function open(content = targetPage) {
  document.body.innerHTML = '<div class="ujn-page">' + content + template + '</div>';
  if (content === targetPage) mount(get('[data-targets]'));
  const dialog = field('dialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new Event('close')); };
  openGrades(dialog);
}
function choose(file) {
  Object.defineProperty(field('file'), 'files', { value: [file], configurable: true });
  field('file').dispatchEvent(new Event('change', { bubbles: true }));
}
describe('本机成绩单预览和应用', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    history.replaceState({}, '', '/tools/targets/');
  });
  afterEach(() => document.body.replaceChildren());

  it('按学期计算，搜索只改变明细，并保留新增学分与目标草稿', () => {
    open();
    enter('paste', grades);
    click('read');
    expect(field('gpa').textContent).toBe('3.92');
    expect(field('result').textContent).toBe('3.9200');
    expect(field('chart').hidden).toBe(false);
    enter('query', '英语');
    expect(document.querySelectorAll('.grade-course:not([hidden])')).toHaveLength(1);
    expect(field('count').textContent).toBe('2 / 2');
    enter('scope', '2026 秋', 'change');
    expect(field('gpa').textContent).toBe('4.20');
    expect(field('query').value).toBe('');
    click('apply');
    expect(field('dialog').open).toBe(false);
    expect(get('#target-current').value).toBe('4.2000');
    expect(get('#target-earned').value).toBe('3');
    get('#target-credits').value = '18';
    get('#target-target').value = '3.8';
    get('#target-credits').dispatchEvent(new Event('input', { bubbles: true }));
    get('[data-mode=exam]').click();
    openGrades(field('dialog'));
    enter('paste', grades);
    click('read');
    click('apply');
    expect(get('#target-credits').value).toBe('18');
    expect(get('#target-target').value).toBe('3.8');
    expect(get('#target-current').value).toBe('3.9200');
    expect(field('rows').children.length).toBe(0);
    expect(field('paste').value).toBe('');
    expect([localStorage.length, sessionStorage.length]).toEqual([0, 0]);
  });

  it('核对状态随计入范围和特殊课程调整而失效，空列表不允许提交', () => {
    open();
    enter('paste', shifts);
    click('read');
    expect(field('apply').disabled).toBe(true);
    click('flag');
    expect(document.querySelectorAll('.grade-course:not([hidden])')).toHaveLength(3);
    click('confirm');
    expect(field('apply').disabled).toBe(false);
    get('.grade-course input').click();
    expect(field('apply').disabled).toBe(true);
    click('confirm');
    enter('scope', '春', 'change');
    expect(field('confirm').checked).toBe(false);
    click('confirm');
    expect(field('apply').disabled).toBe(true);
    get('.grade-course:nth-child(3) input').click();
    expect(field('apply').disabled).toBe(true);
    click('confirm');
    expect(field('apply').disabled).toBe(false);
    expect(field('credits').textContent).toBe('2');
    click('back');
    expect(field('rows').children).toHaveLength(0);
    expect(field('paste').value).toBe(shifts);
    click('close');
    expect(field('paste').value).toBe('');
  });

  it('取消、格式错误和空表格不覆盖原记录，带入综测只触发一次 GPA 事件', () => {
    open('<div data-zc-calculator><input id="zc-gpa" value="4.5"></div>');
    const input = get('#zc-gpa');
    const listener = vi.fn();
    input.addEventListener('input', listener);
    enter('paste', '姓名,学分,成绩\nA,1,80');
    click('read');
    expect(field('error').textContent).toContain('绩点');
    click('example');
    click('read');
    click('close');
    expect(input.value).toBe('4.5');
    openGrades(field('dialog'));
    enter('paste', '课程,学分,绩点\n<img src=x>,1,0');
    click('read');
    expect(field('rows').querySelector('img')).toBeNull();
    expect(field('rows').textContent).toContain('<img src=x>');
    click('apply');
    expect(input.value).toBe('0.0000');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('文件读取期间改用粘贴或关闭时丢弃迟到的结果', async () => {
    open();
    const bytes = new TextEncoder().encode('学分,绩点\n3,5').buffer;
    let resolve;
    const file = { name: 'test.csv', size: 10, arrayBuffer: () => new Promise(done => { resolve = done; }) };
    choose(file);
    expect(field('read').disabled).toBe(true);
    enter('paste', grades);
    resolve(bytes);
    await Promise.resolve();
    click('read');
    expect(field('credits').textContent).toBe('5');
    click('back');
    choose(file);
    click('close');
    resolve(bytes);
    await Promise.resolve();
    expect(field('read').disabled).toBe(true);
    expect(field('paste').value).toBe('');
    expect(field('name').textContent).not.toContain('test.csv');
  });

  it('读取合规的 UTF-8 文本，限制文件类型、大小与带入学分', async () => {
    open();
    choose({ name: '旧数据.xls', size: 100 });
    expect(field('error').textContent).toContain('XLSX');
    choose({ name: '超大.xlsx', size: 10 * 1024 * 1024 });
    expect(field('error').textContent).toContain('8 MB');
    choose({ name: '成绩.csv', size: 50, arrayBuffer: async () => new TextEncoder().encode(grades).buffer });
    await Promise.resolve();
    click('read');
    expect(field('result').textContent).toBe('3.9200');
    click('back');
    enter('paste', '学分,绩点\n' + '100,4\n'.repeat(100));
    click('read');
    expect(field('apply').disabled).toBe(true);
    expect(field('message').textContent).toContain('上限');
  });
});
