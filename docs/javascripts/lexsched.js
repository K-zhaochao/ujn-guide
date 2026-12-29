/* 对接 AS_hqy/LexSched 的公开数据格式。只保留排课字段，不接收对方提供的链接、ID 或会话。 */
import { datesOf, entryId, validDate, validEntry, weekNumbers } from './schedule.js?v=20261229-2';

// LexSched 使用学年起始年份，春季属于上一个自然年开始的学年。其公开版没有夏季学期编号。
export function lexTerm(term) {
  if (!validDate(term?.term)) return null;
  const year = Number(term.term.slice(0, 4));
  if (term.name === '秋季') return { xnm: String(year), xqm: '3' };
  if (term.name === '春季') return { xnm: String(year - 1), xqm: '12' };
  return null;
}

const integer = (n, max) => Number.isSafeInteger(n) && n >= 1 && n <= max;

export function lexCourses(data, term) {
  const rows = Array.isArray(data) ? data : data?.courses ?? data?.courseList;
  if (data?.success === false) throw new Error('LexSched 未能读取课表，请核对学期后重试。');
  if (!rows?.length) throw new Error('LexSched 未返回课程，请核对所选学期。');
  if (!Array.isArray(rows) || rows.length > 500) throw new Error('请提供最多 500 项的 LexSched 课程列表。');
  if (!Array.isArray(term?.periods) || !term.periods.length || !validDate(term.term) ||
      !integer(term.weeks, 52)) throw new Error('未找到学期作息表，请刷新页面再试。');
  return rows.map((raw, index) => {
    const invalid = message => { throw new Error('LexSched 第 ' + (index + 1) + ' 项 · ' + message); };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid('课程格式有误。');
    // 兼容服务端 Course 和小程序 courseList。两者都用 1 表示星期一。
    const stored = Object.hasOwn(raw, 'courseName');
    const day = stored ? raw.onweek : raw.day;
    const firstSection = stored ? raw.startLesson : raw.startSection;
    const count = term.periods.length;
    if (!integer(day, 7)) invalid('星期须为 1 至 7。');
    if (!integer(firstSection, count) || (stored && !integer(raw.duration, count))) invalid('起始节次或课时数无效。');
    const lastSection = stored ? firstSection + raw.duration - 1 : raw.endSection;
    if (!integer(lastSection, count) || firstSection > lastSection) invalid('请核对作息表，节次须为 1 至 ' + count + '。');
    if (!Array.isArray(raw.weeks) || !raw.weeks.length || raw.weeks.length > 52 ||
        raw.weeks.some(n => !integer(n, term.weeks))) invalid('周次须在第 1 至 ' + term.weeks + ' 周内，请检查学期。');
    const selected = new Set(raw.weeks);
    const first = Math.min(...selected), last = Math.max(...selected);
    const parity = first % 2;
    const sameParity = selected.size > 1 && raw.weeks.every(n => n % 2 === parity);
    const text = value => {
      if (value == null) return '';
      if (typeof value !== 'string') invalid('名称、地点和老师应为文字。');
      return value.trim();
    };
    const teacher = text(raw.teacher);
    const item = {
      id: entryId(), title: text(stored ? raw.courseName : raw.name), kind: 'course',
      place: text(stored ? raw.location : raw.position), ...(teacher && { teacher }),
      start: term.periods[firstSection - 1]?.[0], end: term.periods[lastSection - 1]?.[1],
      repeat: sameParity ? (parity ? 'odd' : 'even') : 'all', weekday: day - 1,
      term: term.term, weeks: term.weeks, first, last, ...(term.until && { until: term.until }),
    };
    const skip = weekNumbers(item).filter(n => !selected.has(n));
    if (skip.length) item.skip = skip;
    if (!validEntry(item)) invalid('请核对课程名、地点、教师、节次和周次。');
    if (datesOf(item).length !== selected.size) invalid('有课程超出校历范围，未截掉这些周次，请调整学期。');
    return item;
  });
}


// 登录页只有执行脚本的权限。专用通道不接收来自任意窗口的同名消息。
export function loginFrame(host, semester, { success, failed, close }) {
  const frame = document.createElement('iframe');
  frame.title = 'LexSched 教务登录';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.referrerPolicy = 'no-referrer';
  frame.src = new URL('../assets/lexsched/login.html?v=20261229-3', import.meta.url).href;
  const channel = new MessageChannel();
  let live = true;
  function palette() {
    const style = getComputedStyle(host);
    const css = name => style.getPropertyValue('--ujn-' + name).trim();
    return {
      ink: css('ink'), bg: css('surface'), brand: css('selected'), onBrand: css('on-selected'),
      line: css('muted'), radius: css('field'), mode: css('scheme'),
    };
  }
  // 系统明暗或另一标签页切换主题时只发送颜色，不重新加载登录页。
  const observer = new MutationObserver(() => {
    if (live && frame.isConnected) channel.port1.postMessage({ colors: palette() });
  });
  function dispose() {
    if (!live) return;
    live = false;
    observer.disconnect();
    clearTimeout(timer);
    channel.port1.postMessage('cancel');
    channel.port1.close();
    frame.remove();
  }
  const timer = setTimeout(() => {
    if (live) {
      dispose();
      failed('登录窗口未能载入，请检查网络，或改用本地文件。');
    }
  }, 10000);
  channel.port1.onmessage = ({ data }) => {
    if (!live || !frame.isConnected) return;
    clearTimeout(timer);
    if (data.close) close();
    else if (Number.isFinite(data.height)) frame.style.height = Math.max(200, Math.min(700, data.height + 3)) + 'px';
    else if (Array.isArray(data.courses)) success(data.courses);
  };
  frame.addEventListener('load', () => {
    if (!live || !frame.contentWindow) return;
    observer.observe(document.documentElement, { attributeFilter: ['data-ujn-theme'] });
    observer.observe(document.body, { attributeFilter: ['data-md-color-scheme'] });
    // 沙箱是不透明源，只给此 frame 的 contentWindow 传学期和颜色，不传个人信息。
    frame.contentWindow.postMessage({ ...semester, colors: palette() }, '*', [channel.port2]);
  }, { once: true });
  host.replaceChildren(frame);
  return dispose;
}
