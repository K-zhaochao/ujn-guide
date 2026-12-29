/* 只按明确列出的记录类型导入导出。此模块不遍历浏览器存储，也不访问网络。 */
import { element, icon, records, writeBatch } from './personal.js?v=20261226-1';
import { schedule, beijingDay, downloadFile, iso } from './schedule.js?v=20261229-2';
import { parseSchedule, pickFields, prepareImport } from './schedule-transfer.js?v=20261229-3';
import { collection } from './saved.js?v=20261226-7';
import { pins } from './contacts.js?v=20261229-1';
import { completed, preference } from './arrival.js?v=20261229-1';
import { choices, defaults, entries } from './quick-access.js?v=20261229-1';

import { validAppearance, appearanceFields, appearanceLabel } from './appearance.js?v=20261229-5';

const format = 'ujn-personal';
const limit = 8 * 1024 * 1024;
const campusName = value => value === 'main' ? '主校区' : '舜耕校区';
const groups = {
  timetable: { title: '我的课表', icon: 'calendar', store: schedule, select: pickFields, key: row => row.id },
  bookmarks: { title: '我的收藏', icon: 'bookmark', store: collection,
    select: ({ path, title }) => ({ path, title }), key: row => row.path },
  phones: { title: '置顶电话', icon: 'pin', store: pins },
  arrival: { title: '开学清单', icon: 'check', store: completed },
  campus: { title: '新生指南校区', icon: 'place', store: preference, size: 1,
    describe: rows => campusName(rows[0]) },
  appearance: { title: '主题与明暗', icon: 'tools', store: records('appearance-v1', validAppearance), size: 1,
    select: appearanceFields, describe: rows => appearanceLabel(rows[0]) },
  home: { title: '首页快捷入口', icon: 'home', store: choices, size: defaults.length,
    describe: rows => rows.map(key => entries.get(key)[0]).join('、') },
};
const keys = Object.keys(groups);
const uniqueKey = row => row;
const clone = (key, rows) => rows.map(groups[key].select || uniqueKey);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function localRecords() {
  return Object.fromEntries(keys.map(key => [key, clone(key, groups[key].store.read())]));
}

export function exportRecords(selected, data = localRecords()) {
  const chosen = keys.filter(key => selected.includes(key) && data[key]?.length);
  if (!chosen.length) throw new Error('请至少选择一项有记录的内容。');
  const file = JSON.stringify({ format, version: 1, data: Object.fromEntries(
    chosen.map(key => [key, clone(key, data[key])])
  ) });
  if (new Blob([file]).size > limit) throw new Error('备份超过 8 MiB，请分批选择。');
  return file;
}

export function readBackup(text) {
  let file;
  try { file = JSON.parse(text.trim()); } catch { throw new Error('文件内容不是完整的 JSON。'); }
  if (file?.format === 'ujn-timetable') return { timetable: parseSchedule(text) };
  if (file?.format !== format || file.version !== 1 || !file.data || typeof file.data !== 'object') {
    throw new Error('请选择校园通导出的备份文件。');
  }
  const result = {};
  for (const key of keys) {
    if (!Object.hasOwn(file.data, key)) continue;
    const rows = file.data[key];
    const group = groups[key];
    if (!Array.isArray(rows) || !rows.length || (group.size && rows.length !== group.size) ||
        !rows.every(group.store.valid) || new Set(rows.map(group.key || uniqueKey)).size !== rows.length) {
      throw new Error('“' + group.title + '”数据无效或有重复，尚未写入任何记录。');
    }
    result[key] = clone(key, rows);
  }
  if (!Object.keys(result).length) throw new Error('文件中没有可以恢复的记录。');
  return result;
}

export function previewRestore(data, local = localRecords()) {
  const rows = [];
  for (const key of keys) {
    const incoming = data[key];
    if (!incoming) continue;
    const current = local[key];
    const group = groups[key];
    const conflicts = [];
    let next, message, count;
    if (group.size) {
      const diff = !same(incoming, current);
      next = incoming;
      count = diff ? 1 : 0;
      const action = current.length ? '替换本机设置' : '恢复设置';
      message = (diff ? action : '与本机相同') + ' · ' + group.describe(incoming);
    } else {
      let additions;
      if (key === 'timetable') {
        const plan = prepareImport(incoming, current);
        additions = plan.rows.map(row => row.item);
        for (const row of plan.rows) {
          if (row.conflict) conflicts.push(row.item.title + ' · ' + row.conflict);
        }
      } else {
        const identify = group.key || uniqueKey;
        const known = new Set(current.map(identify));
        additions = incoming.filter(row => !known.has(identify(row)));
      }
      count = additions.length;
      next = [...current, ...additions];
      const skipped = incoming.length - count;
      message = '新增 ' + count + ' 项' + (skipped ? ' · 保留本机 ' + skipped + ' 项' : '');
    }
    // 已有偏好或存在时间冲突时，留给本人决定是否勾选。
    const choose = count > 0 && !(group.size && current.length) && !conflicts.length;
    rows.push({ key, message, next, count, choose, conflicts });
  }
  return { local, rows };
}

export function applyRestore(preview, selected) {
  const changes = preview.rows.filter(row => row.count && selected.includes(row.key));
  if (!changes.length) throw new Error('请先选择需要恢复的内容。');
  const current = localRecords();
  if (changes.some(({ key }) => !same(current[key], preview.local[key]))) {
    throw new Error('本机记录已变化，已重新生成预览，请再次核对。');
  }
  writeBatch(changes.map(({ key, next }) => [groups[key].store, next]));
  return changes.length;
}

function exportRows(data) {
  return keys.map(key => {
    const group = groups[key];
    const count = data[key].length;
    const message = count ? group.describe ? group.describe(data[key]) : count + ' 项记录'
      : group.size ? '使用默认设置' : '暂无记录';
    return { key, message, count, choose: count > 0, conflicts: [] };
  });
}

function viewData(restore, incoming) {
  const title = restore ? incoming ? '核对需要恢复的记录' : '从文件恢复' : '选择要带走的记录';
  const rule = restore ? '课表、收藏、电话和清单合并去重，同一条记录保留本机版本。勾选校区、主题或首页设置后，将用备份中的设置替换本机选择。'
    : '下载的文件可在其他设备的校园通里恢复。仅保存勾选的内容。';
  const preview = restore && incoming ? previewRestore(incoming) : null;
  const rows = restore ? preview?.rows || [] : exportRows(localRecords()).filter(row => row.count);
  return { title, rule, preview, rows };
}

function download(selected) {
  const text = exportRecords(selected);
  downloadFile('济大校园通备份-' + iso(beijingDay()) + '.json', text, 'application/json');
}

function readFile(chosen) {
  if (chosen.size > limit) throw new Error('文件超过 8 MiB，请选择校园通导出的 JSON 文件。');
  return chosen.text().then(readBackup);
}

export function mount(root, createView) {
  if (!root?.isConnected || root.dataset.mounted) return;
  root.dataset.mounted = 'true';
  const get = name => root.querySelector('[data-backup-' + name + ']');
  const operations = root.querySelectorAll('[data-operation]');
  const list = get('list');
  const file = get('file');
  const status = get('status');
  const apply = get('apply');
  const all = get('all');
  const selected = () => [...list.querySelectorAll('input:checked')].map(input => input.value);
  let restore, incoming, preview, revision = 0;
  const defaultName = get('name').textContent;
  if (createView?.({
    root, viewData, applyRestore, readFile, download, defaultName,
    empty: get('empty').querySelector('strong').textContent,
    help: get('empty').querySelector('p').textContent,
    hint: get('select').querySelector('p').textContent,
    labels: Object.fromEntries(keys.map(key => [key, { title: groups[key].title, icon: groups[key].icon }])),
  })) return;

  function show(message = '', error = false) {
    status.textContent = message;
    status.classList.toggle('backup-error', error);
    status.hidden = !message;
  }

  function buttons() {
    const available = list.querySelectorAll('input:enabled').length;
    const checked = selected().length;
    all.hidden = !available;
    all.textContent = checked === available ? '取消全选' : '全选';
    apply.disabled = !checked;
    apply.textContent = (restore ? '确认恢复' : '下载备份') + (checked ? '（' + checked + ' 类）' : '');
  }

  function render() {
    show();
    list.replaceChildren();
    get('select').hidden = !restore;
    const view = viewData(restore, incoming);
    get('title').textContent = view.title;
    get('rule').textContent = view.rule;
    preview = view.preview;
    const { rows } = view;
    const empty = !restore && !rows.length;
    get('empty').hidden = !empty;
    get('title').parentElement.hidden = empty;
    get('bottom').hidden = list.hidden = !rows.length;
    for (const row of rows) {
      const group = groups[row.key];
      const box = element('div', 'backup-item');
      const label = element('label');
      const input = element('input');
      input.type = 'checkbox';
      input.value = row.key;
      input.checked = row.choose;
      input.disabled = !row.count;
      const body = element('span');
      body.append(element('strong', '', group.title), element('small', '', row.message));
      label.append(icon(group.icon), body, input);
      box.append(label);
      if (row.conflicts.length) {
        const details = element('details');
        details.append(element('summary', '', row.conflicts.length + ' 项时间重叠，展开核对'));
        for (const message of row.conflicts) details.append(element('p', '', message));
        box.append(details);
      }
      list.append(box);
    }
    if (rows.length && !rows.some(row => row.count)) {
      show('这些记录已在本机，无需重复恢复。');
    }
    buttons();
  }

  function mode(next) {
    if (next === restore) return;
    restore = next;
    revision++;
    incoming = null;
    file.value = '';
    get('name').textContent = defaultName;
    get('pick').disabled = false;
    for (const button of operations) {
      button.disabled = false;
      button.setAttribute('aria-pressed', String((button.dataset.operation === 'restore') === restore));
    }
    render();
  }
  for (const button of operations) button.addEventListener('click', () => {
    mode(button.dataset.operation === 'restore');
    history.replaceState(history.state, '', location.pathname + location.search + (restore ? '#restore' : ''));
  });
  get('start').addEventListener('click', () => {
    root.querySelector('[data-operation=restore]').click();
    get('pick').focus({ preventScroll: true });
  });
  list.addEventListener('change', buttons);
  all.addEventListener('click', () => {
    const available = list.querySelectorAll('input:enabled');
    const check = selected().length !== available.length;
    for (const input of available) input.checked = check;
    buttons();
  });
  get('pick').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    const run = ++revision;
    incoming = null;
    render();
    file.value = '';
    get('name').textContent = chosen.name;
    get('pick').disabled = true;
    show('正在读取备份…');
    try {
      const data = await readFile(chosen);
      if (!root.isConnected || run !== revision) return;
      incoming = data;
      render();
    } catch (error) {
      if (run === revision) show(error.message || '无法读取备份，请重新选择文件。', true);
    } finally {
      if (run === revision) get('pick').disabled = false;
    }
  });
  apply.addEventListener('click', () => {
    try {
      if (restore) {
        const count = applyRestore(preview, selected());
        render();
        show('已恢复 ' + count + ' 类内容，未选中的记录保持不变。');
      } else {
        download(selected());
        show('备份文件已生成，请保存到自己的安全位置。');
      }
    } catch (error) {
      if (restore) render();
      show(error.message, true);
    }
    if (restore) status.focus({ preventScroll: true });
    status.scrollIntoView?.({ block: 'nearest' });
  });
  root.addEventListener('recordschange', () => {
    // 恢复中的预览留到最终写入时再比对，不能自动替用户勾选新的变动。
    if (restore) return;
    const prior = selected();
    render();
    for (const input of list.querySelectorAll('input:enabled')) input.checked = prior.includes(input.value);
    buttons();
  });
  const follow = () => mode(location.hash === '#restore');
  root.addEventListener('backuplocation', follow);
  follow();
  get('ready').hidden = false;
}

window.addEventListener('storage', event => {
  if (!event.key || keys.some(key => groups[key].store.name === event.key)) {
    document.querySelector('[data-ujn-backup]')?.dispatchEvent(new Event('recordschange'));
  }
});
for (const type of ['hashchange', 'ujn-fragment']) {
  window.addEventListener(type, () => {
    document.querySelector('[data-ujn-backup]')?.dispatchEvent(new Event('backuplocation'));
  });
}
