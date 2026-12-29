import { readFileSync } from 'node:fs';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as study from '../../docs/javascripts/study.js';
import * as support from '../../docs/javascripts/support.js';
import { schedule, beijingInstant } from '../../docs/javascripts/schedule.js?v=20261226-6';
import { mountStudy, mountSupport } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';

const get = selector => document.querySelector(selector);
const field = key => get('[data-study-' + key + ']');
async function click(selector) {
  get(selector).click();
  await nextTick();
}
async function fill(selector, text) {
  const input = get(selector);
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(beijingInstant('2026-09-07', '06:00'));
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  history.replaceState({}, '', '/');
  schedule.write([]);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete navigator.clipboard;
});

async function openStudy() {
  document.body.innerHTML = readFileSync('docs/tools/study.md', 'utf8');
  const root = get('[data-ujn-study]');
  root.dataset.terms = JSON.stringify([{ term: '2026-09-07', weeks: 20 }]);
  await mountStudy(document.body, root, study);
  expect(get('[data-campus-component=StudyPlanner]')).toBeTruthy();
  return root;
}
describe('自习空档、跨窗口更新与撤销', () => {
  it('保存前重新比对当前课表，要求确认新时间', async () => {
    await openStudy();
    expect(field('clock').textContent).toBe('09:00–10:00');
    const event = { id: 'exam', kind: 'exam', title: '考试', place: '十教', date: '2026-09-07',
      start: '09:15', end: '11:30', repeat: 'once' };
    schedule.write([event]);
    await click('[data-study-add]');
    expect(field('status').textContent).toContain('已不可用');
    expect(field('add').disabled).toBe(true);
    expect(schedule.read()).toEqual([event]);
    await click('button[aria-label="下一个可选时间"]');
    expect(field('add').disabled).toBe(false);
    await click('[data-study-add]');
    expect(schedule.read()).toHaveLength(2);
    await click('[data-study-undo]');
    expect(schedule.read()).toEqual([event]);
  });
  it('保留在其他页面编辑过的日程，区分约座与本地安排', async () => {
    await openStudy();
    await click('[data-study-campus=shungeng]');
    await click('[data-study-parts] button:last-child');
    await click('[data-study-add]');
    expect(field('result-tip').textContent).toContain('尚未预约');
    const updated = { ...schedule.read()[0], title: '已修改' };
    expect(updated.place).toBe('舜耕校区图书馆');
    schedule.write([updated]);
    await click('[data-study-undo]');
    expect(field('status').textContent).toContain('没有更改课表');
    expect(schedule.read()).toEqual([updated]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('本页报修草稿', () => {
  it('编辑和撤销不会外发内容，延迟的复制结果不覆盖另一个面板', async () => {
    document.body.innerHTML = readFileSync('docs/tools/support.md', 'utf8');
    const root = get('[data-ujn-support]');
    let resolve;
    navigator.clipboard = { writeText: vi.fn(() => new Promise(done => { resolve = done; })) };
    await mountSupport(document.body, root, support);
    await nextTick();
    await click('[data-draft-copy]');
    expect(get('[data-draft-place]').getAttribute('aria-invalid')).toBe('true');
    await fill('[data-draft-place]', '示例楼');
    await fill('[data-draft-description]', '水龙头滴水');
    await click('[data-draft-clear]');
    expect(get('[data-draft-preview]').value).toBe('');
    await click('[data-draft-undo]');
    await click('[data-draft-copy]');
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('【设施报修】给排水\n主校区 · 示例楼\n水龙头滴水');
    await click('.support-nav a[href="#network"]');
    resolve();
    await nextTick();
    expect(get('[data-draft-preview]').value).toBe('');
    expect(get('[data-draft-status]').textContent).toBe('');
    expect(get('[data-draft-copy]').disabled).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(JSON.stringify(localStorage)).not.toContain('示例楼');
    expect(JSON.stringify(sessionStorage)).not.toContain('示例楼');
  });
});
