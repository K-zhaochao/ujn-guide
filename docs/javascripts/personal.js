// 所有个人数据只留在当前站点。无痕或配额受限时保持本标签页可用，并明确告知。
const fallback = new Map();
const prefix = 'ujn:' + (window.UJN_SITE_ROOT || '/') + ':';
let timer;

export function notice(message) {
  const box = document.querySelector('.ujn-notice');
  if (!box) return;
  clearTimeout(timer);
  box.hidden = false;
  box.textContent = message;
  timer = setTimeout(() => { box.hidden = true; }, 3200);
}

export function records(key, valid) {
  const name = prefix + key;
  return {
    name, valid,
    read() {
      if (fallback.has(name)) return fallback.get(name).slice();
      try {
        const list = JSON.parse(localStorage.getItem(name));
        return Array.isArray(list) ? list.filter(valid) : [];
      } catch {
        return [];
      }
    },
    write(list, message) {
      try {
        if (list.length) localStorage.setItem(name, JSON.stringify(list));
        else localStorage.removeItem(name);
        fallback.delete(name);
        if (message) notice(message);
        return true;
      } catch {
        fallback.set(name, list.slice());
        notice('浏览器无法保存，此次更改仅在当前标签页有效。');
        return false;
      }
    },
  };
}

// 恢复备份时只写经过校验的项目。若配额不足，反向撤销本次已写入的项目。
// 不触碰其他应用的键，也不把一次性恢复误报为已经持久保存。
export function writeBatch(changes) {
  const writes = changes.map(([store, values]) => {
    if (!store.name.startsWith(prefix) || !values.length || !values.every(store.valid)) {
      throw new Error('备份内容不完整，请重新选择文件。');
    }
    return [store.name, JSON.stringify(values)];
  });
  const undo = [];
  try {
    for (const [name, value] of writes) {
      const old = localStorage.getItem(name);
      localStorage.setItem(name, value);
      undo.push([name, old]);
    }
  } catch {
    let restored = true;
    for (const [name, old] of undo.reverse()) {
      try {
        if (old === null) localStorage.removeItem(name);
        else localStorage.setItem(name, old);
      } catch { restored = false; }
    }
    throw new Error(restored ? '没有完成恢复。请检查站点存储权限与可用空间，原有记录已保留。'
      : '部分记录未能还原。请保留备份，检查浏览器存储权限并核对本机数据。');
  }
  for (const [name] of writes) fallback.delete(name);
  document.dispatchEvent(new Event('ujn-restored'));
}

export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.classList.add('ujn-icon');
  use.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#ujn-i-' + name);
  svg.append(use);
  return svg;
}

export function element(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}
