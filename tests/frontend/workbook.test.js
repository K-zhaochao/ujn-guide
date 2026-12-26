import { describe, expect, it } from 'vitest';
import { strToU8, Unzip, UnzipInflate, zipSync } from 'fflate';
import { workbook } from '../../docs/javascripts/workbook.js';
import { parseSchedule } from '../../docs/javascripts/schedule-transfer.js';

const codec = { Unzip, UnzipInflate };
const sheet = rows => '<worksheet><sheetData>' + rows + '</sheetData></worksheet>';
const numbers = list => list.map(n => '<c><v>' + n + '</v></c>').join('');
const text = value => '<c t="inlineStr"><is><t>' + value + '</t></is></c>';
const row = values => '<row>' + values.map(text).join('') + '</row>';
const first = 'xl/worksheets/data.xml';
function fixture(rows, override = {}) {
  const files = {
    'xl/workbook.xml': '<workbook xmlns:r="urn:sample"><sheets>' +
      '<sheet r:id="r2" state="veryHidden" name="不导入"/><sheet r:id="r1" name="课表"/>' +
      '<sheet r:id="r3" name="分数"/><sheet r:id="r4" name="外链"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships>' +
      '<Relationship Id="r3" Target="./worksheets/grades.xml"/>' +
      '<Relationship Id="r2" Target="worksheets/hidden.xml"/>' +
      '<Relationship Id="r1" Target="/xl/worksheets/data.xml"/>' +
      '<Relationship Id="r4" Target="worksheets/hidden.xml" TargetMode="External"/></Relationships>',
    'xl/worksheets/hidden.xml': sheet(row(['隐藏信息'])),
    'xl/worksheets/grades.xml': sheet(row(['平均学分绩点', '综合素质总分']) + '<row>' + numbers([.9999]) + '</row>'),
    [first]: sheet(rows),
    ...override,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([key, value]) => [key, strToU8(value)])));
}
const read = (...args) => workbook(fixture(...args), codec);

describe('本机读取工作簿', () => {
  it('按可见工作表顺序和关系 ID 解析不同路径，跳过隐藏行，空列与末尾的空成绩保留对齐', () => {
    const file = read('<row hidden="1">' + text('保密') + '</row><row>' +
      text('有"引号"') + '<c r="C3"><v>5</v></c></row>');
    expect(file.names).toEqual(['课表', '分数']);
    expect(file.text(0, 'course')).toBe('"有""引号"""\t\t5');
    expect(file.text(1, 'score')).toBe('平均学分绩点\t综合素质总分\n0.9999\t');
    expect(() => file.text(2, 'course')).toThrow(/选择工作表/);
    expect(() => read('').text(0)).toThrow(/没有可读取/);
  });

  it('正确读取中文富文本、共享字符串、原生 Excel 时刻和稀疏列，不转换其他列的小数', () => {
    const file = read(row(['起始时间', '星期', '学分', '课程名', '教室', '结束时间', '周次']) +
      '<row>' + numbers([8 / 24, 3, .1234]) + '<c t="s"><v>0</v></c><c r="F2"><v>0.5</v></c>' +
      text('1-6周（单）') + '</row>', {
      'xl/sharedStrings.xml': '<sst><si><r><t>大学</t></r><r><t>英语</t></r><rPh><t>Yingyu</t></rPh></si></sst>',
    });
    const table = file.text(0, 'course');
    expect(table).toContain('0.1234\t大学英语\t\t0.5');
    expect(parseSchedule(table, { term: '2026-09-07', weeks: 20 })[0]).toMatchObject({
      start: '08:00', end: '12:00', title: '大学英语', place: '', weekday: 2, repeat: 'odd',
    });
  });

  it('公式、错误值、非单行课程与非法单元格不能被静默填入', () => {
    for (const [cell, message] of [
      ['<c><f>1+1</f><v>2</v></c>', /公式/],
      ['<c t="e"><v>#REF!</v></c>', /错误值/],
      [text('数\n学'), /换行/],
      ['<c t="s"><v>1</v></c>', /无法读取/],
      ['<c r="B1"/><c r="A1"/>', /无法读取/],
      ['<c r="5"/>', /无法读取/],
    ]) expect(() => read('<row>' + cell + '</row>').text(0, 'course')).toThrow(message);
  });

  it('不处理损坏、加密、外部实体或不可见的工作簿', () => {
    const bytes = fixture('');
    for (const data of [strToU8('不是 Excel'), bytes.slice(0, -2), bytes.slice(0, -22)]) {
      expect(() => workbook(data, codec)).toThrow(/无法读取/);
    }
    for (const xml of ['<!DOCTYPE workbook><workbook/>', '<!ENTITY xx "text"><workbook/>', '<workbook>']) {
      expect(() => read('', { 'xl/workbook.xml': xml })).toThrow(/无法读取/);
    }
    expect(() => read('', { 'xl/_rels/workbook.xml.rels': '<Relationships/>' })).toThrow(/可见/);
    expect(() => read('', { [first]: '<worksheet/>' }).text(0)).toThrow(/无法读取/);
  });

  // 同时构造 4 MiB 压缩条目和逾 16000 个真实 XML 单元格，给低配 CI 的 jsdom 留出解析时间。
  it('限制文件大小、解压量、行列和非空单元格，不为嵌入的无关媒体解压', { timeout: 20000 }, () => {
    expect(() => workbook(new Uint8Array(8 * 1024 * 1024 + 1), codec)).toThrow(/过大/);
    const big = 'A'.repeat(4 * 1024 * 1024 + 1);
    expect(() => read(big)).toThrow(/过大/);
    expect(read(row(['正常']), { 'xl/media/image1.png': big }).text(0)).toBe('正常');
    for (const rows of [
      row(['A'.repeat(32769)]), '<row><c r="BM1"><v>1</v></c></row>',
      row(['A']).repeat(2001), row(new Array(64).fill('1')).repeat(251),
    ]) expect(() => read(rows).text(0, 'course')).toThrow(/过大/);
  });
});
