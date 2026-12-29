import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import { mountScoring } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';
import { requiredQuality } from '../../ui/src/score-target.js';

const require = createRequire(import.meta.url);
const core = require('../../docs/assets/zongce-calculator/calculator-core.js');
const controller = readFileSync('docs/assets/zongce-calculator/calculator.js', 'utf8');
const page = readFileSync('docs/green-book/scholarship/zongce-calculator.md', 'utf8');
const get = s => document.querySelector(s);
async function click(s) {
  get(s).click();
  await nextTick();
}
async function fill(s, value) {
  const input = get(s);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}

afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  delete window.document$;
  delete window.UJNGuideZongceCore;
});

describe('目标综测分与本地试算', () => {
  it('以显示的四位小数为准，少 0.01 分时应低于目标', () => {
    for (const gpa of [0, 2.88885, 3.5, 4.2307, 5]) {
      for (const quality of [0.01, 23.01, 53.33, 83.07, 99.99, 100]) {
        const score = (amount) => core.calculate({ gpa, quality: amount }, 'direct').total;
        const goal = score(quality);
        const tip = requiredQuality(core, gpa, goal);
        const found = Number(tip.match(/至少需要 ([\d.]+) 分/)[1]);
        expect(score(found)).toBeGreaterThanOrEqual(goal);
        expect(score(found - .01)).toBeLessThan(goal);
      }
    }
  });
  it('区分未填、明确输入 0、无法达到及已经达到，拒绝过多小数位', () => {
    expect(requiredQuality(core, undefined, '3.8')).toContain('先在');
    expect(requiredQuality(core, 0, '１.２５')).toContain('100.00 分');
    expect(requiredQuality(core, 3, '5')).toContain('最多可得 3.5000');
    expect(requiredQuality(core, 4, '3')).toContain('已达到');
    expect(requiredQuality(core, 4, '3.00001')).toContain('最多保留');
  });
  it('编辑课程、应用绩点、定位未填项、清空确认和原模板导入共用一个计算入口', async () => {
    document.body.innerHTML = page;
    window.UJNGuideZongceCore = core;
    window.document$ = { subscribe: boot => boot() };
    window.eval(controller);
    expect(await mountScoring(document.body, get('[data-zc-calculator]'))).toBe(true);
    await fill('[data-zc-course] input[min="0"]', '3');
    await fill('[data-zc-course] input[max="5"]', '3.5');
    await click('[data-zc-action=apply-gpa]');
    expect(get('[data-zc-total]').textContent).toBe('2.6250');
    await click('[data-zc-next]');
    expect(document.activeElement).toBe(get('#zc-zhengzhi'));
    await fill('#zc-goal', '3.625');
    expect(get('#zc-goal-hint').textContent).toContain('80.00 分');
    await click('.zc-reset');
    await click('.zc-reset-prompt button:first-of-type');
    expect(get('#zc-gpa').value).toBe('3.5000');
    await click('.zc-reset');
    await click('[data-zc-action=reset]');
    expect(get('#zc-gpa').value).toBe('');
    expect(get('#zc-goal').value).toBe('');
    await click('[data-zc-action=sample]');
    await click('[data-zc-action=import]');
    expect(get('[data-zc-total]').textContent).toBe('3.7252');
    expect(get('[data-zc-next]')).toBeNull();
  });
});
