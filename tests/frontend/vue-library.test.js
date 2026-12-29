import { readFileSync } from 'node:fs';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountLibrary } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';

const source = readFileSync('docs/javascripts/library.js', 'utf8');
const page = readFileSync('docs/tools/library.md', 'utf8');
const selector = s => document.querySelector(s);
const cards = () => [...document.querySelectorAll('.ujn-library__course')];
const root = () => selector('[data-ujn-library]');
const setup = () => mountLibrary(document.body, root());
const load = async () => {
  window.eval(source);
  await vi.waitFor(() => expect(selector('#library-results').getAttribute('aria-busy')).toBe('false'), { interval: 1 });
};
const courses = Array.from({ length: 35 }, (_, i) => ({
  id: 'c' + i, name: '课程 ' + i, category: i % 2 ? '甲' : '乙', aliases: i % 2 ? ['OS'] : ['数学'],
  papers: i, questions: 35 - i, files: i % 3 ? 0 : 1,
}));
async function change(selectorText, value) {
  const control = selector(selectorText);
  control.value = value;
  control.dispatchEvent(new Event(control.tagName === 'INPUT' ? 'input' : 'change', { bubbles: true }));
  await nextTick();
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: 1, courses }) }));
  document.body.innerHTML = page;
});
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  vi.unstubAllGlobals();
});

describe('资料库课程目录', () => {
  it('组件先就绪时，按别名、分类与资源量组合筛选，重置恢复原始目录', async () => {
    const qq = selector('.ujn-library__group a');
    await setup();
    await load();
    expect(selector('[data-campus-component=CourseLibrary]')).toBeTruthy();
    expect(cards()).toHaveLength(24);
    await change('input', 'ＯＳ');
    expect(cards()).toHaveLength(17);
    await change('select[name=order]', 'papers');
    expect(cards()[0].href).toMatch(/\?course=c33$/);
    selector('.resource-types button:last-child').click();
    await nextTick();
    expect(cards()).toHaveLength(6);
    await change('select[name=category]', '乙');
    expect(cards()).toHaveLength(0);
    selector('.course-empty').click();
    await nextTick();
    expect(cards()[0].href).toMatch(/\?course=c0$/);
    expect(document.activeElement).toBe(selector('input'));
    expect(selector('.ujn-library__group a')).toBe(qq);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('目录先就绪时沿用本页条件，追加结果时把键盘焦点移到首个新条目', async () => {
    await load();
    await change('select[name=resource]', 'papers');
    await setup();
    expect(cards()[0].href).toMatch(/\?course=c1$/);
    selector('.ujn-library__more').click();
    await nextTick();
    expect(cards()).toHaveLength(34);
    expect(document.activeElement).toBe(cards()[24]);
    expect(cards()[24].rel).toBe('noopener noreferrer');
    expect(selector('.ujn-library__more')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('弱网下组件到达前正在输入则保留原控件', async () => {
    await load();
    const input = selector('input');
    input.focus();
    await change('input', '数学');
    expect(await setup()).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(cards()).toHaveLength(18);
  });
});
