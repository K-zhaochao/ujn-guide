import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { calculate, mount } from '../../docs/javascripts/targets.js';

const exam = { usual: '85', weight: '60', target: '80' };
const gpa = { current: '3.4', earned: '80', credits: '20', target: '3.5' };

describe('目标成绩试算', () => {
  it('评估未舍入总评，所需期末分向上取整，满分和零分均有意义', () => {
    const result = calculate('exam', exam);
    expect(result.required).toBe(77);
    expect(result.project(77)).toEqual({ label: '80.2', meets: true });
    expect(result.project(76)).toEqual({ label: '79.6', meets: false });
    expect(calculate('exam', { usual: '0', weight: '100', target: '100' }).required).toBe(100);
    expect(calculate('exam', { usual: '100', weight: '10', target: '80' }).required).toBe(0);
    expect(calculate('exam', { usual: '56.4', weight: '20', target: '61.12' }).required).toBe(80);
    expect(calculate('exam', { usual: '56.4', weight: '20', target: '61.1201' }).required).toBe(81);
    expect(calculate('exam', { usual: '１００', weight: '0.0001', target: '100' }).required).toBe(100);
  });

  it('以学分加权，处理小数学分、目标精度、未达标但显示舍入到目标的情况', () => {
    const result = calculate('gpa', gpa);
    expect(result.required).toBe(3.9);
    expect(result.project(3.9)).toEqual({ label: '3.5', meets: true });
    expect(result.project(3.89).meets).toBe(false);
    expect(calculate('gpa', { ...gpa, target: '3.5001' }).required).toBe(3.91);
    expect(calculate('gpa', { ...gpa, earned: 0, credits: '.5' }).required).toBe(3.5);
    expect(calculate('gpa', { ...gpa, current: '5', earned: '85.5' }).required).toBe(0);
    const close = calculate('gpa', { current: 5, earned: 9999, credits: 0.001, target: 5 });
    expect(close.project(4.99)).toEqual({ label: '< 5', meets: false });
  });

  it('不可达时给出上限，不虚构超范围的分数', () => {
    const result = calculate('gpa', { ...gpa, target: '4' });
    expect(result.required).toBeNull();
    expect(result.project(5)).toEqual({ label: '3.72', meets: false });
    expect(calculate('exam', { ...exam, target: '100' }).possible).toBe(false);
  });

  it('拒绝越界、缺失和异常值，区分 0 和未填写', () => {
    for (const weight of ['0', '1e2', '1,2', '-10', '100.01', '0.00001', '0x10', '0%']) {
      expect(calculate('exam', { ...exam, weight }).errors.weight).toBeTruthy();
    }
    expect(calculate('gpa', { ...gpa, credits: '0' }).errors.credits).toBeTruthy();
    expect(calculate('gpa', { ...gpa, current: '5.0001' }).errors.current).toBeTruthy();
    expect(calculate('gpa', { ...gpa, target: 0, current: ' ' })).toEqual({ missing: 1, errors: {} });
  });
});

const text = readFileSync('docs/tools/targets.md', 'utf8');
const get = selector => document.querySelector(selector);
const change = (selector, value) => {
  get(selector).value = value;
  get(selector).dispatchEvent(new Event('input', { bubbles: true }));
};

describe('成绩规划交互', () => {
  beforeEach(() => {
    history.replaceState({}, '', '/tools/targets/');
    document.body.innerHTML = text.slice(text.indexOf('<div'), text.indexOf('<details'));
    localStorage.clear();
  });

  it('示例须主动填入，切换保留各自输入，清空与错误使先前结果失效', () => {
    const request = vi.spyOn(window, 'fetch');
    const root = get('[data-targets]');
    mount(root);
    mount(root);
    expect(get('[data-result]').textContent).toBe('—');
    get('[data-example]').click();
    expect(get('[data-result]').textContent).toBe('77 分');
    expect(document.activeElement).toBe(get('#target-estimate'));
    change('#target-estimate', 76);
    expect(get('[data-projection]').textContent).toContain('79.6 分 · 未达标');
    get('[data-mode=gpa]').click();
    expect(location.hash).toBe('#gpa');
    get('[data-example]').click();
    expect(get('[data-result]').textContent).toBe('3.90');
    change('#target-credits', 0);
    expect(get('#target-credits').getAttribute('aria-invalid')).toBe('true');
    expect(get('[data-simulation]').hidden).toBe(true);
    expect(get('[data-result]').textContent).toBe('—');
    get('[data-mode=exam]').click();
    expect(get('[data-result]').textContent).toBe('77 分');
    get('[data-clear]').click();
    expect(get('[data-example]').hidden).toBe(false);
    expect(get('[data-simulation]').hidden).toBe(true);
    expect(localStorage.length).toBe(0);
    expect(request).not.toHaveBeenCalled();
    request.mockRestore();
  });

  it('从 GPA 搜索直达第二项，可试算最高绩点', () => {
    history.replaceState({}, '', '/tools/targets/#gpa');
    mount(get('[data-targets]'));
    expect(get('[data-mode=gpa]').getAttribute('aria-pressed')).toBe('true');
    get('[data-example]').click();
    change('#target-target', 4);
    expect(get('[data-explain]').textContent).toContain('3.72');
    expect(get('#target-estimate').value).toBe('5');
    expect(get('[data-result]').textContent).toContain('无法达到');
  });
});
