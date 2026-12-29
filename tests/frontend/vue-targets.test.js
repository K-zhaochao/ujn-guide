import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import { mountTargets } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';
import * as api from '../../docs/javascripts/targets.js';

const text = readFileSync('docs/tools/targets.md', 'utf8');
const get = selector => document.querySelector(selector);
const click = async selector => { get(selector).click(); await nextTick(); };
async function type(selector, value) {
  get(selector).value = value;
  get(selector).dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}
beforeEach(async () => {
  history.replaceState({}, '', '/tools/targets/');
  document.body.innerHTML = text.slice(text.indexOf('<div'), text.indexOf('<details'));
  const root = get('[data-targets]');
  expect(await mountTargets(document.body, root, api)).toBe(true);
  api.mount(root);
});
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  history.replaceState({}, '', '/');
});
describe('Vue 成绩规划', () => {
  it('小步试算可跨越达标线，切换方式保留草稿，越界立即撤回结果', async () => {
    await click('[data-example]');
    expect(get('[data-result]').textContent).toBe('77 分');
    expect(get('[data-projection]').textContent).toBe('80.2 分 · 达标');
    await click('.target-adjust button');
    expect(get('[data-projection]').textContent).toBe('79.6 分 · 未达标');
    await click('[data-mode=gpa]');
    await click('[data-example]');
    expect(get('[data-result]').textContent).toBe('3.90');
    await click('.target-adjust button');
    expect(get('[data-range-value]').textContent).toBe('3.89');
    await type('#target-target', '4');
    expect(get('[data-explain]').textContent).toContain('3.72');
    await type('#target-credits', '0');
    expect(get('#target-credits').getAttribute('aria-invalid')).toBe('true');
    expect(get('[data-simulation]')).toBeNull();
    await click('[data-mode=exam]');
    expect(get('#target-usual').value).toBe('85');
    expect(get('[data-result]').textContent).toBe('77 分');
    await click('[data-clear]');
    expect(document.activeElement).toBe(get('#target-usual'));
    expect(get('[data-result]').textContent).toBe('—');
  });

  it('从期末分数页直接导入汇总时，只更新当前绩点与学分', async () => {
    await click('[data-mode=gpa]');
    await click('[data-example]');
    await click('[data-mode=exam]');
    const event = new CustomEvent('ujn-grade-result', {
      cancelable: true, detail: { current: '4.1200', earned: '7.5' },
    });
    expect(get('[data-targets]').dispatchEvent(event)).toBe(false);
    await nextTick();
    expect(location.hash).toBe('#gpa');
    expect(get('#target-current').value).toBe('4.1200');
    expect(get('#target-earned').value).toBe('7.5');
    expect(get('#target-credits').value).toBe('20');
    expect(get('#target-target').value).toBe('3.5');
    expect(JSON.stringify([localStorage, sessionStorage, location.href])).not.toContain('4.1200');
  });
});
