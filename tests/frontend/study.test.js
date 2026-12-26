import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shortcuts } from '../../docs/javascripts/campus-index.js';
import { DAY, beijingInstant, iso, schedule } from '../../docs/javascripts/schedule.js?v=20261226-4';
import { availableDay, availableWeek, choicesFor, clock, durationLabel, periods } from '../../docs/javascripts/study-time.js';
import { mount } from '../../docs/javascripts/study.js';

const monday = Date.parse('2026-09-07');
const morning = beijingInstant('2026-09-07', '06:00');
const query = { duration: 60, walk: 10, now: morning };
const entry = (start, end, id = 'plan') => ({
  id, title: '示例课程', place: '示例教室', kind: 'exam', repeat: 'once', date: iso(monday), start, end,
});
const external = () => window.dispatchEvent(new StorageEvent('storage', { key: schedule.name }));
const markup = readFileSync('docs/tools/study.md', 'utf8');
const get = key => document.querySelector('[data-study-' + key + ']');
function update(key, value) {
  const input = get(key);
  input.value = String(value);
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
function visit(hash = '') {
  history.replaceState({}, '', '/tools/study/' + hash);
  document.body.innerHTML = markup;
  const root = document.querySelector('[data-ujn-study]');
  root.dataset.terms = JSON.stringify([{ term: '2026-09-07', weeks: 20 }]);
  mount(root);
  return root;
}

describe('按北京时刻计算图书馆自习空档', () => {
  it('合并互相覆盖的课、没有空隙的课与闭馆时间', () => {
    const classes = [
      entry('09:00', '11:30'), entry('08:10', '09:40'), entry('09:00', '09:25'),
      entry('11:50', '12:10'), entry('15:55', '16:30'), entry('21:30', '23:00'),
    ];
    const { gaps, starts } = availableDay(monday + DAY, classes, query);
    expect(gaps).toEqual([[420, 480], [1000, 1280]]);
    expect(starts).toEqual([420, 1000, 1005, 1020, 1035, 1050, 1065, 1080, 1095,
      1110, 1125, 1140, 1155, 1170, 1185, 1200, 1215, 1220]);
    expect(choicesFor(starts, periods[0]).suggested).toBe(420);
    expect(choicesFor(starts, periods[1]).suggested).toBe(1000);
    expect(choicesFor(starts, periods[2]).suggested).toBe(1140);
    expect(clock(1220)).toBe('20:20');
    expect(durationLabel(95)).toBe('1 小时 35 分钟');
  });

  it('到馆时刻向后对齐，精确保留边缘时刻，不把已过去的时间交给用户', () => {
    const latest = beijingInstant(iso(monday), '20:50');
    expect(availableDay(monday, [], { ...query, now: latest }).starts).toEqual([1260]);
    expect(availableDay(monday, [], { ...query, now: latest + 1 }).gaps).toEqual([]);
    expect(availableDay(monday - DAY, [], query).starts).toEqual([]);
    expect(availableDay(monday + DAY, [], { ...query, now: latest + 1 }).gaps).toEqual([[420, 720], [960, 1320]]);
    expect(availableDay(monday, [entry('00:00', '09:57'), entry('11:17', '22:00')], query).starts).toEqual([607]);
    expect(availableDay(monday, [], { ...query, now: morning + 123 * 60000 + 1 }).starts[0]).toBe(495);
  });

  it('共享单双周与单次调课规则，一周的最后一天也要包含在内', () => {
    const lesson = {
      ...entry('07:10', '10:00'), kind: 'course', repeat: 'odd', weeks: 20, first: 1, last: 20,
      term: iso(monday), weekday: 0, skip: [3],
    };
    const sunday = { ...entry('07:10', '09:10'), date: '2026-09-13' };
    const week = availableWeek(monday, [lesson, sunday], query);
    expect(week).toHaveLength(7);
    expect(week.map(x => x.count)).toEqual([1, 0, 0, 0, 0, 0, 1]);
    expect(week[0].starts[0]).toBe(610);
    expect(week.at(-1).starts[0]).toBe(560);
    expect(availableWeek(monday + 7 * DAY, [lesson], query)[0].count).toBe(0);
    expect(availableWeek(monday + 14 * DAY, [lesson], query)[0].count).toBe(0);
    expect(availableWeek(monday + 28 * DAY, [lesson], query)[0].count).toBe(1);
  });

  it('以逐分钟枚举交叉核对不同课表、时长和预留时间的所有允许起点', () => {
    let seed = 9801;
    const random = limit => {
      seed = (seed * 48271) % 2147483647;
      return seed % limit;
    };
    for (let trial = 0; trial < 100; trial++) {
      const date = monday + (trial % 7) * DAY;
      const bounds = Array.from({ length: random(10) }, () => {
        const from = random(1400);
        return [from, Math.min(from + 1 + random(180), 1439)];
      });
      const duration = [30, 45, 60, 90, 120, 180][random(6)];
      const walk = random(31);
      const result = availableDay(date, bounds.map(([a, b]) => entry(clock(a), clock(b))), { ...query, duration, walk });
      if (trial % 7 === 1) bounds.push([720 + walk, 960 - walk]);
      const expected = [];
      for (let t = 420; t <= 1320 - duration; t++) {
        if (bounds.every(([a, b]) => t + duration <= a - walk || t >= b + walk)) expected.push(t);
      }
      expect(result.starts).toEqual(expected.filter((v, i) =>
        v % 15 === 0 || expected[i - 1] !== v - 1 || expected[i + 1] !== v + 1));
    }
  });

  it('拒绝超出范围和不可计算的输入', () => {
    for (const values of [{ duration: 29 }, { duration: 901 }, { walk: -1 }, { walk: NaN }, { now: Infinity }]) {
      expect(() => availableDay(monday, [], { ...query, ...values })).toThrow(RangeError);
    }
  });
});

describe('自习助手与本机课表', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(morning);
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
    delete Element.prototype.scrollIntoView;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    history.replaceState({}, '', '/');
    schedule.write([]);
  });

  it('默认沿用校区偏好，支持显式直达和切换且不修改开学清单', async () => {
    localStorage.setItem('ujn:/:arrival-campus-v1', '["shungeng"]');
    const root = visit();
    mount(root);
    expect(get('days').children).toHaveLength(7);
    expect(get('target').textContent).toContain('舜耕校区图书馆');
    expect(get('map').hash).toBe('#shungeng-library');
    expect(get('special').textContent).toContain('舜耕');
    visit('#main');
    expect(get('map').hash).toBe('#main-library');
    expect(get('special').hidden).toBe(true);
    document.getElementById('shungeng').click();
    expect(location.hash).toBe('#shungeng');
    expect(localStorage.getItem('ujn:/:arrival-campus-v1')).toBe('["shungeng"]');
    history.replaceState({}, '', '#main');
    window.dispatchEvent(new Event('ujn-fragment'));
    expect(get('map').hash).toBe('#main-library');
    const [study] = await shortcuts('课间空档');
    expect(study.url).toMatch(/^https?:\/\/.*\/tools\/study\/$/);
    expect(study.external).toBeFalsy();
    expect(study.area).toBe('学业');
    expect((await shortcuts('东校区自习'))[0].url).toMatch(/tools\/study\/#shungeng$/);
    expect((await shortcuts('约座'))[0].url).toBe('https://seat.ujn.edu.cn/');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('周二跳过闭馆时段，支持校区、空档、任意可用时刻和提前预约日期', () => {
    visit();
    expect(get('summary').textContent).toContain('还没有本机课表');
    get('days').children[1].click();
    expect(get('special').textContent).toContain('周二');
    expect(get('gaps').children).toHaveLength(2);
    update('duration', 90);
    update('walk', 15);
    get('parts').children[1].click();
    expect(get('clock').textContent).toBe('16:00–17:30');
    expect(get('arrive').textContent).toContain('16:15');
    get('gaps').firstChild.click();
    expect(get('start').value).toBe('420');
    update('start', 495);
    expect(get('clock').textContent).toBe('08:15–09:45');
    get('days').children[2].click();
    expect(get('arrive').textContent).toContain('9月8日 起可约座');
    expect(get('plan').hash).toBe('#day-2026-09-09');
  });

  it('添加一次事项并准确撤销，不会把本地计划当作已约座', () => {
    const exam = entry('10:00', '11:00');
    schedule.write([exam]);
    visit('#shungeng');
    expect(get('summary').textContent).toContain('已避开 1 项');
    get('parts').children[2].click();
    get('add').click();
    get('add').click();
    expect(schedule.read()).toEqual([exam, {
      id: expect.any(String), title: '图书馆自习', kind: 'task', place: '舜耕校区图书馆',
      start: '19:00', end: '20:00', repeat: 'once', date: '2026-09-07',
    }]);
    expect(get('result-tip').textContent).toContain('尚未预约');
    expect(get('open').hash).toBe('#day-2026-09-07');
    expect(location.hash).toBe('#shungeng');
    expect(get('result-heading')).toBe(document.activeElement);
    const changed = { ...exam, title: '新事项' };
    schedule.write([changed, schedule.read()[1]]);
    get('undo').click();
    expect(schedule.read()).toEqual([changed]);
    expect(get('status').textContent).toContain('已撤销');
    expect(get('start').value).toBe('1140');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('课表刚发生变化且还没收到存储通知时不写入冲突计划，撤销不删除已修改的计划', () => {
    visit();
    const exam = entry('09:30', '10:45');
    schedule.write([exam]);
    get('add').click();
    expect(get('status').textContent).toContain('重新选择');
    expect(get('add').disabled).toBe(true);
    expect(schedule.read()).toEqual([exam]);
    get('parts').children[2].click();
    get('add').click();
    expect(schedule.read()).toHaveLength(2);
    const edited = [exam, { ...schedule.read()[1], place: '别处' }];
    schedule.write(edited);
    get('undo').click();
    expect(schedule.read()).toEqual(edited);
    expect(get('status').textContent).toContain('没有更改课表');
  });

  it('其它标签页使旧时段失效时，需要主动重新选择才能加入课表', () => {
    visit();
    schedule.write([entry('08:45', '09:00')]);
    external();
    expect(get('start').value).toBe('');
    expect(get('add').disabled).toBe(true);
    external();
    expect(get('start').value).toBe('');
    update('start', 630);
    expect(get('add').disabled).toBe(false);
    expect(get('clock').textContent).toBe('10:30–11:30');
    get('add').click();
    schedule.write([]);
    external();
    expect(get('result').hidden).toBe(true);
    expect(get('status').textContent).toContain('日程已更新');
  });

  it('单次排程不重复占用，新安排避开上一段路程；若无空档可换天', () => {
    visit();
    get('add').click();
    get('again').click();
    expect(get('result').hidden).toBe(true);
    expect(get('start').value).toBe('610');
    schedule.write([entry('06:00', '22:00')]);
    external();
    expect(get('empty').hidden).toBe(false);
    get('next').click();
    expect(get('date').textContent).toContain('9月8日');
    expect(get('add').disabled).toBe(false);
    schedule.write(Array.from({ length: 7 }, (_, i) => ({
      ...entry('06:00', '22:00', 'busy-' + i), date: iso(monday + i * DAY),
    })));
    visit();
    expect(get('next').hidden).toBe(true);
    expect(get('empty').hidden).toBe(false);
  });

  it('保留精确到分钟的有效选项，浏览器拒绝存储时明确提示临时保存', () => {
    schedule.write([entry('07:10', '09:23')]);
    visit();
    expect(get('start').value).toBe('573');
    update('walk', 5);
    expect(get('start').value).toBe('573');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceeded'); });
    get('add').click();
    expect(get('result-heading').textContent).toContain('当前标签页');
    expect(schedule.read()[1].start).toBe('09:33');
  });

  it('闭馆前剩余不足时自动选择明天，北京时间跨年时刷新并提示学期之外', () => {
    vi.setSystemTime(beijingInstant('2027-12-31', '23:59'));
    visit();
    expect(get('date').textContent).toContain('1月1日');
    expect(get('special').textContent).toContain('假期');
    expect(get('days').children[1].getAttribute('aria-pressed')).toBe('true');
    vi.advanceTimersByTime(61000);
    expect(get('days').children[0].getAttribute('aria-pressed')).toBe('true');
    expect(get('plan').hash).toBe('#day-2028-01-01');
  });
});
