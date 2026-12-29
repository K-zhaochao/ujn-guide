import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { backup, open, parseSchedule, prepareImport } from '../../docs/javascripts/schedule-transfer.js';
import { datesOf, iso, schedule } from '../../docs/javascripts/schedule.js?v=20261226-6';

const term = { term: '2026-09-07', weeks: 20 };
const csv = '\uFEFF课程名,星期,开始时间,结束时间,周次,重复,地点\r\n' +
  '"高数,一",星期一,8:30:00,10:00,第1-16周,单周,十教\r\n' +
  '英语,１,8：30,9:30,2~16,双周,十一教\r\n' +
  '会议,周天,10:40,11:40,17,每周,';
const tsv = '语文\t1\t8:00\t10:00\t1-2\t每周\t图书馆';
const get = selector => document.querySelector(selector);

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

describe('表格导入与课表备份', () => {
  it('识别含引号和 BOM 的 CSV、WPS 制表符、时间、单双周和空地点', () => {
    const entries = parseSchedule(csv, term);
    expect(entries[0]).toMatchObject({
      title: '高数,一', repeat: 'odd', weekday: 0, first: 1, last: 16, start: '08:30', place: '十教',
    });
    expect(datesOf(entries[0])).toHaveLength(8);
    expect(entries[1]).toMatchObject({ title: '英语', start: '08:30', repeat: 'even', weekday: 0 });
    expect(entries[2]).toMatchObject({ weekday: 6, place: '' });
    expect(datesOf(entries[2]).map(iso)).toEqual(['2027-01-03']);
    expect(parseSchedule(tsv, term)[0].place).toBe('图书馆');
    expect(parseSchedule('高数,周三,8:30,9:00,1', term)[0].repeat).toBe('all');
  });

  it('节次成对转换，允许单节、连续节次和全角数字，拒绝混用或倒序', () => {
    const config = { ...term, periods: [['08:00', '08:50'], ['08:55', '09:45']] };
    expect(parseSchedule('高数,周五,第１节,第２节,1-16', config)[0]).toMatchObject({ start: '08:00', end: '09:45' });
    expect(parseSchedule('高数,周五,2,2,1-16', config)[0]).toMatchObject({ start: '08:55', end: '09:45' });
    for (const input of ['2,1', '0,2', '1,3', '08:00,2', '1,09:45']) {
      expect(() => parseSchedule('高数,周五,' + input + ',1-16', config)).toThrow(/节次/);
    }
  });

  it('按表头选择列，识别单节、组合时间、嵌入在周次的单双周及空的最后一列', () => {
    const config = { ...term, periods: [['08:00', '08:50'], ['08:55', '09:45']] };
    const columns = '任课教师,教室,上课周次,上课星期,课程名称,上课节次,学分,单双周（选填）';
    const lines = [
      '李,十教302,第1周至第6周（双）,星期 三,高数,第 1–2 节,3',
      '孙,,1-16(单周),礼拜天,音乐,第２节,0.5,单',
      '张,十一教,1-6、8-16,1,英语,10：15 ～ 12：00,2,每周',
    ];
    const entries = parseSchedule([columns, ...lines].join('\n'), config);
    expect(entries[0]).toMatchObject({ weekday: 2, start: '08:00', end: '09:45', repeat: 'even', place: '十教302' });
    expect(entries[1]).toMatchObject({ weekday: 6, start: '08:55', end: '09:45', repeat: 'odd', place: '' });
    expect(entries[2]).toMatchObject({ weekday: 0, start: '10:15', end: '12:00', skip: [7] });
    expect(parseSchedule('周次,下课时间,星期几,课程,上课时间\n2,10:10,1,实验,9:10', term)[0])
      .toMatchObject({ start: '09:10', end: '10:10', title: '实验' });
    expect(parseSchedule('课程名,一,8:00,9:00,1', term)[0].title).toBe('课程名');
  });

  it('错误表头和歧义数据给出对应行号，禁止猜测重复规则、缺失的节次或时间', () => {
    for (const head of ['课程名,星期,开始节,结束节', '课程名称,周次,时间', '课程名称,周次,星期,地点',
      '课程名,课程名称,周次,星期,节次']) {
      expect(() => parseSchedule(head + '\n数学,周一,1,2,1-6', term)).toThrow(/第 1 行/);
    }
    const header = '课程名,星期,节次,周次,重复\n';
    for (const line of ['数学,周一,08:00,1-6', '数学,周一,1-2-3,2', '数学,周一,1-,2',
      '数学,周一,08:00-09:00,1-16周(单),双周', '数学,周一,08:00-09:00,1-2,,多出的列']) {
      expect(() => parseSchedule(header + line, term)).toThrow(/第 2 行/);
    }
    expect(() => parseSchedule('数学,周一,0.33333,0.5,1-6', term)).toThrow(/分钟/);
  });

  it('夏季的最后一个周末不生成课程，备份和恢复也保留截止日', () => {
    const summer = { term: '2027-07-05', weeks: 3, until: '2027-07-23' };
    const entries = parseSchedule('高数,周六,08:00,09:45,1-3', summer);
    expect(datesOf(entries[0]).map(iso)).toEqual(['2027-07-10', '2027-07-17']);
    expect(parseSchedule(backup(entries), term)).toEqual(entries);
    expect(() => parseSchedule('高数,周六,08:00,09:45,3', summer)).toThrow(/没有符合/);
    expect(() => parseSchedule(backup(entries).replace('2027-07-23', '2027-07-30'), term)).toThrow(/无效/);
  });

  it('分段教学周可搭配单双周，备份保留例外，不和已跳过的日期冲突', () => {
    const input = '实验,周一,8:00,9:00,第1至3周、7、9-13周,单周,西实';
    const courses = parseSchedule(input, term);
    expect(courses[0]).toMatchObject({ first: 1, last: 13, repeat: 'odd', skip: [5] });
    expect(datesOf(courses[0]).map(iso)).toEqual([
      '2026-09-07', '2026-09-21', '2026-10-19', '2026-11-02', '2026-11-16', '2026-11-30',
    ]);
    expect(prepareImport(parseSchedule('体测,周一,8:15,9:30,5', term), courses).conflicts).toBe(0);
    const saved = backup(courses);
    expect(JSON.parse(saved).version).toBe(2);
    expect(parseSchedule(saved, term)).toEqual(courses);
    expect(() => parseSchedule(saved.replace('[5]', '[4]'), term)).toThrow(/无效/);
    expect(parseSchedule('实验,周三,8:00,9:00,"1-3,5,7-10"', term)[0].skip).toEqual([4, 6]);
    expect(parseSchedule('实验,周三,8:00,9:00,１－３／５／７－１０', term)[0].skip).toEqual([4, 6]);
    expect(() => parseSchedule('实验,周三,8:00,9:00,1-3、、8', term)).toThrow(/范围/);
    expect(() => parseSchedule('实验,周三,8:00,9:00,2、4、6,单周', term)).toThrow(/没有符合/);
  });

  it('定位有误的行，不会把不完整的课表直接写入浏览器', () => {
    for (const row of [
      '无效', '高数,周八,08:30,10:00,1', '高数,三,08:30,10:00,2-1', '高数,4,08:00,08:00,1',
      '高数,三,12:60,13:10,1', '高数,3,8:00,9:00,1-21', '高数,周二,08:30,10:00,2,单周',
      '高数,4,08:00,10:00,1,未知', '"高数,三,08:30,10:00,1', '高数,4,08:30,10:00,1,,,额外列',
    ]) expect(() => parseSchedule(tsv + '\n\n' + row, term)).toThrow(/第 3 行/);
    expect(() => parseSchedule('', term)).toThrow(/粘贴/);
    expect(() => parseSchedule(Array(501).fill(tsv).join('\n'), term)).toThrow(/分批/);
    expect(schedule.read()).toEqual([]);
  });

  it('按实际日期与时间查重，不把单双周交替的两门课当成冲突', () => {
    const entries = parseSchedule(csv, term);
    expect(prepareImport(entries, []).conflicts).toBe(0);
    expect(prepareImport(parseSchedule(csv, term), entries)).toMatchObject({ rows: [], skipped: 3 });
    const result = prepareImport([...entries, ...parseSchedule(tsv, term)], []);
    expect(result.rows.at(-1).conflict).toContain('2026-09-07 与「高数,一」重叠');
    expect(prepareImport(entries, parseSchedule(tsv, term)).conflicts).toBe(2);
  });

  it('换学期后恢复原记录，跳过本机已编辑的同 ID 日程，不导入多余属性', () => {
    const rows = [...parseSchedule(csv, term), {
      id: 'one', kind: 'exam', title: '考试', place: '', date: '2027-01-19',
      start: '10:00', end: '12:00', repeat: 'once',
    }];
    const saved = backup(rows.map(row => ({ ...row, private: 'skip' })));
    expect(saved).not.toContain('skip');
    expect(parseSchedule(saved, { term: '2027-03-01', weeks: 18 })).toEqual(rows);
    expect(prepareImport(rows, [{ ...rows[0], title: '新名称' }]).skipped).toBe(1);
    for (const invalid of ['{', '{}', backup([]), backup([rows[0], rows[0]]), backup([{ ...rows[0], kind: 'toString' }])]) {
      expect(() => parseSchedule(invalid, term)).toThrow();
    }
  });

  it('跳过重叠时只比较保留项，拒绝的课程不会占用其他天或导致连锁跳过', () => {
    const list = parseSchedule([
      '实验,周一,8:00,9:00,2-4',
      '讨论,周一,8:30,9:30,1-4',
      '英语,周一,9:00,10:00,2-4',
      '数学,周一,8:30,9:30,1',
    ].join('\n'), term);
    const names = rows => rows.map(row => row.item.title);
    expect(prepareImport(list, []).conflicts).toBe(3);
    expect(names(prepareImport(list, [], { skipOverlaps: true }).rows)).toEqual(['实验', '英语', '数学']);
    expect(names(prepareImport(list, [list[1]], { skipOverlaps: true }).rows)).toEqual([]);
  });

  it('先预览再写入，期间有其他标签页写入时要求重新确认，粘贴内容只当文字处理', () => {
    document.body.innerHTML = readFileSync('docs/tools/timetable.md', 'utf8');
    const dialog = get('[data-transfer-dialog]');
    Object.assign(dialog, {
      showModal() { this.open = true; },
      close() { this.open = false; this.dispatchEvent(new Event('close')); },
    });
    const done = vi.fn();
    open(dialog, term, done);
    get('[data-paste]').value = tsv.replace('语文', '<img src=x>');
    get('[data-read]').click();
    expect(schedule.read()).toHaveLength(0);
    expect(get('[data-import-rows] img')).toBeNull();
    expect(get('[data-import-rows] strong').textContent).toBe('<img src=x>');
    schedule.write(parseSchedule(csv, term));
    get('[data-apply]').click();
    expect(get('[data-transfer-error]').textContent).toContain('本机日程已更改');
    expect(get('[data-apply]').textContent).toContain('仍导入');
    expect(done).not.toHaveBeenCalled();
    get('[data-apply]').click();
    expect(done).toHaveBeenCalledOnce();
    expect(schedule.read()).toHaveLength(4);
    expect(get('[data-paste]').value).toBe('');
    open(dialog, term, done);
    get('[data-paste]').value = csv;
    get('[data-read]').click();
    expect(get('[data-transfer-error]').textContent).toContain('已在课表中');
    expect(get('[data-apply]').hidden).toBe(true);
  });
});
