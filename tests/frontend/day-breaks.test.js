import { describe, it, expect } from 'vitest';
import { dayBreaks } from '../../ui/src/day-breaks.js';

describe('课表日视图间隔', () => {
  it('第一项之前、首尾相接和重叠的时段都不显示间隔', () => {
    expect(dayBreaks([])).toEqual([]);
    const entries = [
      { start: '08:00', end: '09:45' },
      { start: '09:45', end: '10:00' },
      { start: '10:15', end: '12:00' },
      { start: '12:30', end: '14:00' },
      { start: '16:00', end: '17:00' },
      { start: '18:20', end: '19:00' },
    ];
    expect(dayBreaks(entries)).toEqual(['', '', '15 分钟', '30 分钟', '2 小时', '1 小时 20 分钟']);
  });

  it('重叠课只从最晚结束时刻算到下一项，不改变课表顺序或条目', () => {
    const entries = Object.freeze([
      { start: '08:00', end: '11:50' }, { start: '08:00', end: '12:00' },
      { start: '09:00', end: '10:00' }, { start: '11:00', end: '11:30' },
      { start: '12:10', end: '13:00' },
    ].map(Object.freeze));
    expect(dayBreaks(entries)).toEqual(['', '', '', '', '10 分钟']);
  });
});
