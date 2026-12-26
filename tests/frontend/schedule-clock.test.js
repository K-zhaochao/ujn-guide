import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentSlots, minuteClock, watchDay } from '../../docs/javascripts/schedule-clock.js';

const day = Date.parse('2026-12-28');
const time = clock => Date.parse('2026-12-28T' + clock + '+08:00');
const first = { start: '08:00', end: '09:00' };
const second = { start: '09:00', end: '09:45' };
const appointment = { start: '08:30', end: '10:00' };

describe('北京时间下的实时日程', () => {
  it('只显示今天还没结束的安排，同一时刻的下一项全部保留', () => {
    const same = { start: '08:00', end: '08:20' };
    const entries = [second, first, same];
    const now = time('07:59:59');
    const due = currentSlots(entries, day, now);
    expect([...due.keys()]).toEqual([first, same]);
    expect(due.get(first)).toEqual({ active: false, minutes: 1, left: '1 分钟', progress: 0 });
    expect(currentSlots(entries, day - 86400000, now).size).toBe(0);
    expect(currentSlots(entries, day + 86400000, now).size).toBe(0);
    expect(currentSlots(entries, day, time('09:45')).size).toBe(0);
    expect(currentSlots([], day, now).size).toBe(0);
  });

  it('相邻安排在整分钟交接，重叠安排独立计算进度和剩余时间', () => {
    const rows = [first, second, appointment];
    const active = currentSlots(rows, day, time('08:30'));
    expect([...active.keys()]).toEqual([first, appointment]);
    expect(active.get(first)).toEqual({ active: true, minutes: 30, left: '30 分钟', progress: 50 });
    expect(active.get(appointment).progress).toBe(0);
    const later = currentSlots(rows, day, time('09:00'));
    expect([...later.keys()]).toEqual([second, appointment]);
    expect(later.get(appointment).progress).toBe(33);
    expect(later.get(second).minutes).toBe(45);
    expect(currentSlots(rows, day, time('09:59:59')).get(appointment).minutes).toBe(1);
  });

  it('较长等待时间显示为小时和分钟，不出现 0 分钟后开始', () => {
    expect(currentSlots([first], day, time('05:00')).get(first).left).toBe('3 小时');
    expect(currentSlots([first], day, time('06:15:54')).get(first).left).toBe('1 小时 45 分');
    expect(currentSlots([first], day, time('08:00')).get(first).active).toBe(true);
  });
});

describe('日程时钟生命周期', () => {
  let root;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(time('07:59:40'));
    root = document.createElement('section');
    document.body.append(root);
  });

  afterEach(() => {
    root.remove();
    vi.restoreAllMocks();
    window.dispatchEvent(new Event('pageshow'));
    vi.useRealTimers();
  });

  it('手工刷新与自动刷新共用一个整分钟计时器，最后一项结束时停止', () => {
    const paint = vi.fn(now => now < time('08:01'));
    const refresh = minuteClock(root, paint);
    refresh();
    refresh();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(19_999);
    expect(paint).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1);
    expect(paint).toHaveBeenLastCalledWith(time('08:00'));
    vi.advanceTimersByTime(60_000);
    expect(paint).toHaveBeenLastCalledWith(time('08:01'));
    expect(vi.getTimerCount()).toBe(0);
    window.dispatchEvent(new Event('pageshow'));
    expect(paint).toHaveBeenCalledTimes(4);
  });

  it('后台暂停，恢复时跨过午夜按本地时钟补齐日期，返回缓存不重复换日', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const days = vi.fn();
    const paint = vi.fn(() => true);
    watchDay(root, days);
    minuteClock(root, paint)();
    expect(vi.getTimerCount()).toBe(2);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(86400000);
    expect(paint).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(days).toHaveBeenLastCalledWith(day + 86400000);
    expect(paint).toHaveBeenLastCalledWith(Date.now());
    window.dispatchEvent(new Event('pageshow'));
    expect(days).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(2);
  });

  it('离开页面不保留午夜或整分钟任务，不回写旧节点', () => {
    const paint = vi.fn(() => true);
    const days = vi.fn();
    watchDay(root, days);
    minuteClock(root, paint)();
    root.remove();
    window.dispatchEvent(new Event('pageshow'));
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(86400000);
    expect(days).toHaveBeenCalledTimes(1);
    expect(paint).toHaveBeenCalledTimes(1);
  });
});
