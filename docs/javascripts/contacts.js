/* 只保存分组和科室名。打开电话页时从当前索引取号码，避免把旧电话永久留在置顶列表。 */
import { element, icon, records } from './personal.js?v=20261226-1';
import { phoneRows } from './campus-index.js?v=20261229-1';

export const pins = records('pinned-phones-v1', key => {
  if (typeof key !== 'string' || key.length > 1024) return false;
  try {
    const parts = JSON.parse(key);
    return Array.isArray(parts) && parts.length === 2 && JSON.stringify(parts) === key &&
      parts.every(value => typeof value === 'string' && value.trim() && !/[\x00-\x1f\x7f]/.test(value));
  } catch { return false; }
});
const keyOf = hit => JSON.stringify([hit.detail, hit.title]);
const defaults = new Map([
  ['信息化服务大厅（校园卡服务）西/东', '校园卡服务'],
  ['校园网管理中心（网络运维）西/东', '校园网运维'],
  ['公寓管理中心', '公寓管理中心'],
  ['学籍管理科', '学籍管理科'],
  ['资助管理中心', '资助管理中心'],
  ['读者服务中心', '图书馆读者服务'],
]);
export function directContact(hit) {
  return !/[、，,；;]/.test(hit.title) && hit.lines.length > 0 && hit.lines.length <= 3 &&
    hit.lines.every(line => /^(0531[-－ ]\d{8}|1[3-9]\d{9})(?:（[^（）]+）)?$/.test(line));
}

window.addEventListener('storage', event => {
  if (!event.key || event.key === pins.name) {
    document.querySelector('[data-contacts]')?.dispatchEvent(new Event('pinschange'));
  }
});

export function contacts(root, panel) {
  const grid = panel.querySelector('.ujn-contact-grid');
  const directory = new Map();
  const duplicates = new Set();
  const names = new Map();
  let pinned = new Set(pins.read());
  let show = true;
  let loading;

  function update(button) {
    const active = pinned.has(button.dataset.pin);
    button.setAttribute('aria-pressed', String(active));
    button.title = (active ? '取消置顶' : '置顶') + ' ' + button.dataset.office;
    button.setAttribute('aria-label', button.title);
  }

  function pinButton(hit) {
    if (!directory.has(keyOf(hit)) || !directContact(hit)) return null;
    const button = element('button', 'ujn-icon-button ujn-contact-pin');
    button.type = 'button';
    button.dataset.pin = keyOf(hit);
    button.dataset.office = hit.title;
    button.append(icon('pin'));
    update(button);
    button.addEventListener('click', () => {
      const key = keyOf(hit);
      const keys = pins.read();
      const present = keys.includes(key);
      pins.write(present ? keys.filter(value => value !== key) : [key, ...keys],
        present ? '已取消置顶' : '已置顶到电话大全');
      refresh();
    });
    return button;
  }

  function card(hit, label) {
    const box = element('div', 'ujn-contact');
    const header = element('div', 'ujn-contact-title');
    const link = element('a', '', label || hit.title);
    link.href = hit.rowUrl;
    link.title = hit.detail + ' · ' + hit.title;
    header.append(link, pinButton(hit));
    box.append(header);
    if (!label) box.append(element('small', '', hit.detail));
    for (const line of hit.lines) box.append(element('div', 'ujn-finder__number', line));
    window.UJNDirectory.dialLinks(box);
    return box;
  }

  function refresh() {
    pinned = new Set(pins.read());
    root.querySelectorAll('[data-pin]').forEach(update);
    const focused = grid.contains(document.activeElement) && document.activeElement.dataset.pin;
    const ordered = [...pinned].filter(key => directory.has(key));
    for (const key of names.keys()) if (!pinned.has(key)) ordered.push(key);
    grid.replaceChildren(...ordered.map(key => card(directory.get(key), names.get(key))));
    panel.hidden = !show || !ordered.length;
    if (focused) {
      const buttons = [...grid.querySelectorAll('button[data-pin]')];
      (buttons.find(button => button.dataset.pin === focused) || buttons[0])?.focus({ preventScroll: true });
    }
  }

  function populate(rows) {
    if (!panel.isConnected) return;
    const seen = new Set();
    for (const hit of rows) {
      const key = keyOf(hit);
      if (seen.has(key)) duplicates.add(key);
      seen.add(key);
      if (directContact(hit)) directory.set(key, hit);
    }
    for (const key of duplicates) directory.delete(key);
    for (const [office, label] of defaults) {
      const matches = [...directory].filter(([, hit]) => hit.title === office &&
        new URL(hit.url).pathname.endsWith('/phone-book/organizations/'));
      if (matches.length === 1) names.set(matches[0][0], label);
    }
    refresh();
  }

  function load() {
    // 首次断网后，下一次检索与常用电话一起重试，避免同名科室误置顶。
    loading ??= phoneRows().then(populate).catch(() => {
      loading = null;
      panel.hidden = true;
    });
  }

  panel.addEventListener('pinschange', refresh);
  load();
  return {
    pinButton,
    visible(value) {
      load();
      show = value;
      panel.hidden = !show || !grid.childElementCount;
    },
  };
}
