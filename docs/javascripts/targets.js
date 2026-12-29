import { element } from './personal.js?v=20261226-1';

export const plans = {
  exam: {
    title: '课程成绩', need: '期末至少要考', estimate: '假设期末考到', total: '预计总评',
    help: '平时分按百分制填写，占比请查看课程要求。',
    fields: [
      ['usual', '平时成绩', '分', '85', 100],
      ['weight', '期末占比', '%', '60', 100, true],
      ['target', '目标总评', '分', '80', 100],
    ],
    max: 100, units: 1, suffix: ' 分',
  },
  gpa: {
    title: '学分与绩点', need: '新增课程平均绩点至少为', estimate: '假设新增平均绩点', total: '预计累计 GPA',
    help: '只填写计入绩点的学分。当前 GPA 请按教务系统显示值填写。',
    fields: [
      ['current', '当前 GPA', '', '3.4', 5],
      ['earned', '已修学分', '学分', '80', 9999],
      ['credits', '新增学分', '学分', '20', 9999, true],
      ['target', '目标 GPA', '', '3.5', 5],
    ],
    max: 5, units: 100, suffix: '',
  },
};

// 输入统一放大至整数。上限内乘积小于 10^13，避免浮点误差将刚好够的分数再加 1。
const scale = 10000;
function parse(text, max, positive) {
  const value = String(text ?? '').normalize('NFKC').trim();
  if (!value) return { empty: true };
  if (!/^(?:\d{1,5}(?:\.\d{0,4})?|\.\d{1,4})$/.test(value)) return { error: '请输入数字，最多四位小数' };
  const amount = Math.round(Number(value) * scale);
  if (amount > max * scale || (positive && amount === 0)) {
    return { error: positive ? '请填大于 0 且不超过 ' + max + ' 的数' : '请填 0 到 ' + max + ' 之间的数' };
  }
  return { amount };
}

export function calculate(mode, values) {
  const { max, units, fields } = plans[mode];
  const inputs = {}, errors = {};
  for (const [key, , , , limit, positive] of fields) {
    const { amount, error } = parse(values[key], limit, positive);
    if (error) errors[key] = error;
    if (amount != null) inputs[key] = amount;
  }
  const missing = fields.length - Object.keys(inputs).length;
  if (missing) return { errors, missing };
  const exam = mode === 'exam';
  const known = exam ? inputs.usual : inputs.current;
  const other = exam ? inputs.weight : inputs.credits;
  const done = exam ? 100 * scale - other : inputs.earned;
  const fixed = known * done;
  const goal = inputs.target * (other + done);
  const step = other * (scale / units);
  const ticks = Math.max(0, Math.ceil((goal - fixed) / step));
  const possible = ticks <= max * units;
  // 显示时才舍入，目标比较始终使用未舍入值。
  function project(expected) {
    const total = fixed + Math.round(expected * units) * step;
    const rounded = Math.floor((total + (other + done) / 2) / (other + done));
    const value = rounded / scale;
    const label = total < goal && rounded === inputs.target
      ? '< ' + value : (rounded * (other + done) !== total ? '约 ' : '') + value;
    return { label, meets: total >= goal };
  }
  return { required: possible ? ticks / units : null, possible, project };
}

export function formatScore(mode, value) {
  return value.toFixed(mode === 'gpa' ? 2 : 0) + plans[mode].suffix;
}

// 原生与 Vue 视图共用同一套边界判断和提示语，尤其区分“已足够”和“无法达到”。
export function summary(mode, result, empty) {
  const plan = plans[mode];
  if (result.missing) {
    const info = Object.keys(result.errors).length ? '请检查标出的数值。' :
      empty ? '填写成绩和目标后自动试算，也可以先试试示例。' : '还需填写 ' + result.missing + ' 项。';
    return { title: plan.need, score: '—', info };
  }
  if (!result.possible) {
    const info = (mode === 'exam' ? '期末即使考到 100 分，总评最高为 ' : '新增课程若均为 5.0，累计 GPA 最高为 ') +
      result.project(plan.max).label + plan.suffix + '。';
    return { title: '按当前条件', score: '暂时无法达到', info };
  }
  const info = result.required === 0
    ? mode === 'exam' ? '平时成绩的加权分已达到目标。仍需参加考试并满足课程要求。' : '按当前学分计算，已有绩点足以保持目标。'
    : mode === 'exam' ? '按整数分向上取整，还需满足课程的卷面分要求。' : '按学分加权估算，所需平均绩点向上取到两位小数。';
  return { title: plan.need, score: formatScore(mode, result.required), info };
}

export function focusResult(root) {
  const get = selector => root.querySelector(selector);
  const range = get('input[type=range]');
  if (!range?.isConnected) return;
  // 点击示例是为了看结果。聚焦滑块可直接试算，也不会让手机键盘盖住结果。
  range.focus({ preventScroll: true });
  const output = get('.target-output');
  const bottom = output?.getBoundingClientRect().bottom;
  const dock = document.querySelector('.ujn-dock')?.getBoundingClientRect().height || 0;
  if (!output || bottom <= window.innerHeight - dock - 8) return;
  // 在小屏上尽量同时展示输入和结果，避免把方式切换按钮截在固定页头下方。
  const header = document.querySelector('.md-header')?.getBoundingClientRect().height || 0;
  const space = window.innerHeight - header - dock - 24;
  const anchor = [get('.ujn-switch'), get('[data-open-grades]'), get('.target-inputs')].find(node =>
    node && bottom - node.getBoundingClientRect().top <= space);
  (anchor || output).scrollIntoView?.({ block: 'start' });
}

export function mount(root) {
  if (!root?.isConnected || root.dataset.mounted) return;
  root.dataset.mounted = 'true';
  const get = selector => root.querySelector(selector);
  const buttons = root.querySelectorAll('[data-mode]');
  const range = get('input[type=range]');
  const fields = get('[data-fields]');
  const drafts = { exam: {}, gpa: {} };
  let mode, plan, result, rows;

  function preview() {
    if (!result?.project) return;
    const value = Number(range.value);
    const predicted = result.project(value);
    get('[data-range-value]').textContent = formatScore(mode, value);
    range.setAttribute('aria-valuetext', formatScore(mode, value));
    get('[data-projection]').textContent = predicted.label + plan.suffix + (predicted.meets ? ' · 达标' : ' · 未达标');
    get('[data-projection]').classList.toggle('meets-target', predicted.meets);
  }

  function update() {
    for (const { key, input } of rows) drafts[mode][key] = input.value;
    result = calculate(mode, drafts[mode]);
    const empty = rows.every(({ input }) => !input.value);
    get('[data-example]').hidden = !empty;
    get('[data-clear]').hidden = empty;
    for (const { key, input, error } of rows) {
      error.textContent = result.errors?.[key] || '';
      input.setAttribute('aria-invalid', String(Boolean(error.textContent)));
    }
    const { title, score, info } = summary(mode, result, empty);
    get('[data-simulation]').hidden = !result.project;
    get('[data-result-label]').textContent = title;
    get('[data-result]').textContent = score;
    get('[data-result]').classList.toggle('unreachable', result.possible === false);
    get('[data-explain]').textContent = info;
    if (result.missing) return;
    range.value = result.required ?? plan.max;
    preview();
  }

  function activate(next) {
    if (next === mode) return;
    mode = next;
    plan = plans[mode];
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    get('[data-input-title]').textContent = plan.title;
    get('[data-help]').textContent = plan.help;
    get('[data-range-label]').textContent = plan.estimate;
    get('[data-projection-title]').textContent = plan.total;
    get('[data-scale-max]').textContent = plan.max;
    range.max = plan.max;
    range.step = 1 / plan.units;
    rows = plan.fields.map(([key, name, unit, example]) => {
      const row = element('div', 'target-field');
      const input = element('input');
      input.type = 'text';
      input.inputMode = 'decimal';
      input.autocomplete = 'off';
      input.id = 'target-' + key;
      input.maxLength = 12;
      input.placeholder = '如 ' + example;
      input.value = drafts[mode][key] || '';
      const label = element('label', '', name);
      label.htmlFor = input.id;
      const box = element('div', 'target-value');
      box.append(input, element('span', '', unit));
      const error = element('span', 'target-error');
      error.id = input.id + '-error';
      input.setAttribute('aria-describedby', error.id);
      row.append(label, box, error);
      return { row, input, key, example, error };
    });
    fields.replaceChildren(...rows.map(({ row }) => row));
    update();
  }

  for (const button of buttons) button.addEventListener('click', () => {
    activate(button.dataset.mode);
    history.replaceState(history.state, '', location.pathname + location.search + (mode === 'gpa' ? '#gpa' : ''));
  });
  fields.addEventListener('input', event => { if (!event.isComposing) update(); });
  fields.addEventListener('compositionend', update);
  range.addEventListener('input', preview);
  get('[data-example]').addEventListener('click', () => {
    for (const { input, example } of rows) input.value = example;
    update();
    focusResult(root);
  });
  get('[data-clear]').addEventListener('click', () => {
    for (const { input } of rows) input.value = '';
    update();
    rows[0].input.focus();
  });
  const fromAddress = () => activate(location.hash === '#gpa' ? 'gpa' : 'exam');
  root.addEventListener('ujn-targetlocation', fromAddress);
  fromAddress();
  get('[data-target-loading]').hidden = true;
  get('[data-target-ready]').hidden = false;
}

for (const type of ['hashchange', 'ujn-fragment']) {
  window.addEventListener(type, () => {
    document.querySelector('[data-targets]')?.dispatchEvent(new Event('ujn-targetlocation'));
  });
}
