/* 只采纳每门课已经给出的课程绩点。学分绩点是乘积，百分制换算依据不一，不代算。 */
import { cells } from './course-text.js?v=20261226-5';

const columns = {
  title: ['课程', '课程名', '课程名称', '课程中文名称', '科目', '科目名称', 'coursename', 'course'],
  code: ['课程代码', '课程号', '课程编号', '课号', 'coursecode'],
  credit: ['学分', '课程学分', '学分数', 'credit', 'credits'],
  points: ['绩点', '课程绩点', '单科绩点', '成绩绩点', '绩点值', 'gpa', 'gradepoint'],
  term: ['学期', '开课学期', '修读学期', '学年学期', 'semester', 'term'],
  year: ['学年', '学年度', '开课学年', '修读学年', 'year'],
};
const special = ['考试性质', '考试类型', '修读性质', '重修标记', '重修标志', '是否重修', '成绩性质', '课程性质', '是否补考', '成绩备注', '备注'];
const normalize = value => value.normalize('NFKC').toLowerCase().replace(/\s/g, '');
const scale = 10000;

function matchColumns(row) {
  const keys = row.map(normalize);
  const layout = {};
  for (const [name, labels] of Object.entries(columns)) {
    const found = keys.map((key, i) => labels.includes(key) ? i : -1).filter(i => i >= 0);
    if (found.length > 1 && ['title', 'credit', 'points'].includes(name)) {
      throw new Error('存在多个“' + keys[found[0]] + '”类表头，请只保留一列。');
    }
    layout[name] = found[0];
  }
  if (layout.credit == null) return null;
  if (layout.points == null) {
    if (keys.includes('学分绩点') || keys.includes('课程学分绩点')) {
      throw new Error('“学分绩点”通常是学分与绩点的乘积。请复制单门课程的“绩点”列。');
    }
    throw new Error('缺少“绩点”列。请使用教务系统的课程绩点，不能用百分制成绩代替。');
  }
  layout.special = keys.flatMap((name, i) => special.includes(name) ? [{ name, i }] : []);
  return layout;
}

function units(value) {
  const text = value.normalize('NFKC').trim();
  if (!/^(?:\d{1,5}(?:\.\d{0,4})?|\.\d{1,4})$/.test(text)) return null;
  return Math.round(Number(text) * scale);
}

function readCourse(values, layout, number) {
  const text = key => values[layout[key]] || '';
  const year = text('year').replace(/学年$/, '');
  const period = text('term');
  const term = [year && !period.startsWith(year) ? year + ' 学年' : '',
    /^[1-3]$/.test(period) ? '第 ' + period + ' 学期' : period].filter(Boolean).join(' · ');
  const credit = units(text('credit'));
  const points = units(text('points'));
  const title = text('title');
  const code = text('code');
  if ([title, term, code].some(value => value.length > 100 || /[\x00-\x1F\x7F]/.test(value))) {
    throw new Error('第 ' + number + ' 行的课程、代码或学期内容过长或含异常字符。');
  }
  const aggregate = /^(?:合计|小计|总计|平均|平均成绩|平均绩点|平均学分绩点|累计绩点|学期合计|学年合计)[：:]?$/.test(title);
  const issue = aggregate ? '疑似汇总行' :
    layout.title != null && !title && !code ? '缺少课程名称' :
    !credit || credit > 100 * scale ? '学分需大于 0 且不超过 100' :
    points === null || points > 5 * scale ? '缺少 0–5 的课程绩点' : '';
  const retake = layout.special.some(({ name, i }) => {
    const value = normalize(values[i] || '');
    if (/^(?:否|无|0|非重修|不重修|正常|正常考试)$/.test(value)) return false;
    return /重修|补考|缓考|免修/.test(value) || (/重修|补考/.test(name) && /^(?:1|是|y|true)$/.test(value));
  });
  return { title: title || code || '第 ' + number + ' 行', code, term, number, credit, points, issue, retake,
    keys: [code && 'code/' + normalize(code), title && 'name/' + normalize(title)].filter(Boolean) };
}

export function parseGrades(source) {
  if (source.length > 2 * 1024 * 1024) throw new Error('表格过大，请只保留课程明细。');
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const courses = [];
  const seen = new Map();
  let layout, separator;
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    if (!layout && index > 19) break;
    if (line.length > 32768) throw new Error('表格中有过长的行，请仅复制成绩明细区域。');
    const values = cells(line, separator);
    if (values.length > 64) throw new Error('表格列数过多，请只保留课程相关的列。');
    if (!layout) {
      layout = matchColumns(values);
      if (layout) separator = line.includes('\t') ? '\t' : ',';
      continue;
    }
    if (!values.some(Boolean)) continue;
    if (courses.length >= 500) throw new Error('每次最多试算 500 门课程，请分批读取。');
    const item = readCourse(values, layout, index + 1);
    for (const key of item.keys) {
      const other = seen.get(key);
      if (other) item.repeat = other.repeat = true;
      else seen.set(key, item);
    }
    courses.push(item);
  }
  if (!layout) throw new Error('请包含“学分”和“绩点”两列表头，课程名称、学年、学期可选。');
  if (!courses.length) throw new Error('没有读取到课程，请检查表头和数据行。');
  for (const item of courses) {
    item.flagged = Boolean(item.issue || item.retake || item.repeat);
    item.selected = !item.flagged;
  }
  return courses;
}

// 输入最多四位小数。500 门课、每门 100 学分、绩点 5 时加权和仍是安全整数。
// 直接对加权和舍入，避免 3.49495 先取四位再取两位导致显示 3.50。
export function gradeSummary(courses) {
  let credits = 0, weighted = 0, count = 0, flagged = 0;
  for (const item of courses) {
    if (item.flagged) flagged++;
    if (!item.selected || item.issue) continue;
    credits += item.credit;
    weighted += item.credit * item.points;
    count++;
  }
  function round(unit) {
    if (!credits) return null;
    const divisor = credits * (scale / unit);
    return Math.floor((2 * weighted + divisor) / (2 * divisor)) / unit;
  }
  return { count, flagged, credits: credits / scale, gpa: round(scale), display: round(100) };
}

export function courseDetails(item) {
  return [item.term, item.code && item.code !== item.title ? item.code : '', item.issue,
    item.repeat ? '疑似重复' : '', item.retake ? '特殊考试或修读记录' : ''].filter(Boolean).join(' · ');
}

export function coursePoints(item) {
  return item.issue ? '未计入' : item.credit / scale + ' 学分 × ' + item.points / scale;
}
