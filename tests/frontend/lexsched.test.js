import { afterEach, describe, expect, it } from 'vitest';
import { lexCourses, lexTerm } from '../../docs/javascripts/lexsched.js';
import { backup, parseSchedule, prepareImport } from '../../docs/javascripts/schedule-transfer.js';
import { datesOf, iso, schedule, validEntry } from '../../docs/javascripts/schedule.js?v=20261229-2';

const fall = {
  term: '2026-09-07', weeks: 20, name: '秋季',
  periods: [['08:00', '08:50'], ['08:55', '09:45'], ['10:15', '11:05'], ['11:10', '12:00']],
};
const raw = {
  name: ' 课程 A ', teacher: '甲老师', day: 2, position: '十教 302',
  startSection: 3, endSection: 4, weeks: [7, 1, 1, 3], session: 'do-not-save',
};
const mini = { courseName: '课程 A', teacher: '甲老师', onweek: 2, location: '十教 302', startLesson: 3,
  duration: 2, weeks: [1, 3, 7], id: 'external-id', password: 'do-not-save' };
afterEach(() => localStorage.clear());

describe('LexSched 两种课程格式', () => {
  it('按校历匹配学年和学期，不猜测不支持的学期', () => {
    expect(lexTerm(fall)).toEqual({ xnm: '2026', xqm: '3' });
    expect(lexTerm({ term: '2027-02-22', name: '春季' })).toEqual({ xnm: '2026', xqm: '12' });
    expect(lexTerm({ term: '2027-07-05', name: '夏季' })).toBeNull();
    expect(lexTerm({ term: 'bad', name: '秋季' })).toBeNull();
    expect(lexTerm({ term: '2027-02-22' })).toBeNull();
  });

  it('从服务端及小程序读取任意周次与老师，去重并生成本机 ID，预览不写入', () => {
    for (const input of [[raw], { success: true, courses: [raw] }, [mini], { courseList: [mini] }]) {
      const [entry] = parseSchedule(JSON.stringify(input), fall);
      expect(entry).toMatchObject({
        title: '课程 A', place: '十教 302', teacher: '甲老师', kind: 'course', weekday: 1,
        repeat: 'odd', start: '10:15', end: '12:00', first: 1, last: 7, skip: [5],
      });
      expect(datesOf(entry).map(iso)).toEqual(['2026-09-08', '2026-09-22', '2026-10-20']);
      expect(entry.id).not.toBe(mini.id);
      expect(backup([entry])).not.toContain('do-not-save');
      expect(parseSchedule(backup([entry]))).toEqual([entry]);
    }
    const candidates = lexCourses([raw, mini], fall);
    expect(prepareImport(candidates, [])).toMatchObject({ skipped: 1, conflicts: 0 });
    expect(prepareImport(candidates, [candidates[0]]).rows).toHaveLength(0);
    expect(schedule.read()).toEqual([]);
  });

  it('星期日、单节、双周及不连续排课都按原始表还原', () => {
    const [sunday, mixed] = lexCourses([
      { ...raw, day: 7, endSection: 3, weeks: [2, 4, 6] },
      { ...mini, weeks: [1, 2, 5] },
    ], fall);
    expect(sunday).toMatchObject({ weekday: 6, repeat: 'even', start: '10:15', end: '11:05' });
    expect(datesOf(sunday).map(iso)).toEqual(['2026-09-20', '2026-10-04', '2026-10-18']);
    expect(mixed).toMatchObject({ repeat: 'all', skip: [3, 4] });
    expect(validEntry({ ...sunday, teacher: { html: true } })).toBe(false);
  });

  it('最后一周被校历截短时不会静默丢课', () => {
    const short = { ...fall, term: '2027-07-05', weeks: 3, until: '2027-07-23' };
    expect(() => lexCourses([{ ...raw, day: 7, weeks: [1, 3] }], short)).toThrow(/超出校历/);
  });

  it.each([
    { name: '' }, { day: 0 }, { day: 8 }, { day: '1' }, { weeks: [0] }, { weeks: [] },
    { weeks: [1, 21] }, { weeks: [3.5] }, { weeks: '1,3' }, { teacher: 'x'.repeat(81) },
    { startSection: -1 }, { endSection: 5 }, { startSection: 4, endSection: 2 }, { position: {} },
  ])('格式错误时整批拒绝并指出行号 %j', broken => {
    expect(() => lexCourses([raw, { ...raw, ...broken }], fall)).toThrow(/第 2 项/);
  });
  it('拒绝空数据、错误状态、无效备份和缺失节次', () => {
    expect(() => lexCourses({ success: false, courses: [raw] }, fall)).toThrow(/未能读取/);
    expect(() => lexCourses([], fall)).toThrow(/未返回/);
    expect(() => lexCourses(Array(501).fill(raw), fall)).toThrow(/500/);
    expect(() => lexCourses([raw], { ...fall, periods: [] })).toThrow(/作息表/);
    expect(() => parseSchedule(JSON.stringify({ format: 'other', courses: [raw] }), fall)).toThrow(/校园通/);
    expect(() => parseSchedule(JSON.stringify([{ ...mini, duration: 0 }]), fall)).toThrow(/课时数/);
  });
});
