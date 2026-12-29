/* Material re-executes this page-local script on instant navigation. */
(function () {
  'use strict';

  const origin = 'https://济大资料.cc';
  // Pages 发布与浏览器使用同一份白名单校验，不把未知字段打包进备用目录。
  if (typeof module === 'object' && module.exports) {
    module.exports = { origin, catalogue };
    return;
  }
  const root = document.querySelector('[data-ujn-library]');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = 'true';

  const controls = root.querySelector('[role=search]');
  const input = controls.querySelector('input');
  const category = controls.querySelector('[name=category]');
  const resource = controls.querySelector('[name=resource]');
  const status = root.querySelector('[role=status]');
  const note = root.querySelector('.ujn-library__source');
  const loading = root.querySelector('.ujn-library__loading');
  const backupURL = new URL('../../assets/library/catalogue.json', document.baseURI);
  const retry = root.querySelector('.ujn-library__retry');
  const results = root.querySelector('.ujn-library__results');
  const more = root.querySelector('.ujn-library__more');
  const batchSize = 24;
  const normalize = value => value.normalize('NFKC').replace(/\s/g, '').toLowerCase();
  let courses;
  let selection;
  let matches = [];
  let shown = 0;

  function catalogue(data) {
    const ids = new Set();
    const label = value => typeof value === 'string' && value.trim() && value.length <= 200;
    const count = value => Number.isSafeInteger(value) && value >= 0;
    if (data?.version !== 1 || !Array.isArray(data.courses) || !data.courses.length) throw Error();
    return data.courses.map(course => {
      const { id, name, category, aliases, papers, questions, files } = course;
      if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,159}$/i.test(id) || ids.has(id)
          || !label(name) || !label(category) || !Array.isArray(aliases) || !aliases.every(label)
          || ![papers, questions, files].every(count)) throw Error();
      ids.add(id);
      return { id, name, category: category.trim(), aliases, papers, questions, files };
    });
  }

  function card(course) {
    if (course.card) return course.card;
    const link = document.createElement('a');
    link.className = 'ujn-library__course';
    link.href = origin + '/#/?course=' + encodeURIComponent(course.id);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const title = document.createElement('strong');
    title.textContent = course.name;
    const group = document.createElement('small');
    group.textContent = course.category;
    const counts = document.createElement('small');
    counts.className = 'ujn-library__counts';
    for (const [key, label] of [['papers', '套试卷'], ['questions', '道题'], ['files', '个文件']]) {
      const item = document.createElement('span');
      const amount = document.createElement('b');
      amount.textContent = course[key];
      if (course[key]) item.className = 'has-material';
      item.append(amount, ' ' + label);
      if (counts.childElementCount) counts.append(' · ');
      counts.append(item);
    }
    const action = document.createElement('span');
    action.textContent = '打开 ↗';
    link.append(title, group, counts, action);
    course.card = link;
    return link;
  }

  function renderBatch() {
    const batch = matches.slice(shown, shown + batchSize).map(card);
    if (shown === 0) results.replaceChildren(...batch);
    else results.append(...batch);
    shown += batch.length;
    const remaining = matches.length - shown;
    more.hidden = remaining === 0;
    if (remaining) more.textContent = '加载更多课程（' + Math.min(batchSize, remaining) + ' 门）';
    const total = (selection[1] ? selection[1] + ' · ' : '') +
      (selection.some(Boolean) ? '找到 ' : '共收录 ') + matches.length + ' 门课程';
    status.textContent = !matches.length ? '没有匹配的课程，试试其他名称或重置筛选。'
      : remaining ? total + '，已显示 ' + shown + ' 门' : total;
    return batch[0];
  }

  function find(query, group, type) {
    return courses.filter(course =>
      (!group || course.category === group) && (!type || course[type] > 0) &&
      (!query || course.terms.some(term => term.includes(query))));
  }

  function filter() {
    const next = [normalize(input.value), category.value, resource.value];
    if (!courses || selection?.every((value, index) => value === next[index])) return;
    selection = next;
    matches = find(...selection);
    shown = 0;
    renderBatch();
  }

  async function read(backup) {
    const url = backup ? backupURL.href : origin + '/data/campus.json';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), backup ? 3000 : 6000);
    try {
      const response = await fetch(url, {
        credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
        cache: 'no-cache', signal: controller.signal,
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (backup && (typeof data.snapshotDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.snapshotDate))) throw Error();
      return { entries: catalogue(data), date: backup ? data.snapshotDate : '' };
    } finally {
      clearTimeout(timeout);
    }
  }

  async function load() {
    retry.hidden = true;
    status.textContent = '正在加载课程目录…';
    results.setAttribute('aria-busy', 'true');
    loading.hidden = false;
    try {
      // 发布时若已确认资料站不允许本站跨域读取，就直接展示当次同步的站内目录。
      const localFirst = root.dataset.ujnLibrary === 'snapshot' || navigator.onLine === false;
      let directory;
      try {
        directory = await read(localFirst);
      } catch {
        if (!root.isConnected) return;
        status.textContent = localFirst ? '正在读取资料站目录…' : '正在读取站内备用目录…';
        directory = await read(!localFirst);
      }
      if (!root.isConnected) return;
      courses = directory.entries;
      const groups = new Map();
      for (const course of courses) {
        course.terms = [course.name, ...course.aliases].map(normalize);
        groups.set(course.category, (groups.get(course.category) || 0) + 1);
      }
      for (const [name, count] of groups) category.add(new Option(name + '（' + count + '）', name));
      if (directory.date) {
        note.textContent = (localFirst ? '站内目录 · ' : '站内备用目录 · ') + directory.date + ' 同步，数量以资料站为准。';
        note.hidden = false;
      }
      root.querySelector('.ujn-library__title small').hidden = false;
      // 即时导航与整页加载的顺序不同。目录只读取和校验一次，两种界面共用同一份数据。
      root.ujnCatalogue = {
        origin, groups, batchSize, source: note.textContent, normalize, find,
        current: () => ({ query: input.value, group: category.value, type: resource.value, shown }),
      };
      root.dispatchEvent(new Event('ujn-catalogue-ready'));
      if (controls.isConnected) {
        filter();
        controls.hidden = false;
        window.UJNSelects?.(controls);
      }
    } catch {
      if (!root.isConnected) return;
      status.textContent = '暂时无法加载课程目录。请稍后重试，或先加入下方的 QQ 群查找资料。';
      retry.hidden = false;
    } finally {
      loading.hidden = true;
      results.setAttribute('aria-busy', 'false');
    }
  }

  retry.addEventListener('click', async () => {
    await load();
    if (root.isConnected && (document.activeElement === document.body || document.activeElement === retry)) {
      (retry.hidden ? root.querySelector('input') : retry)?.focus();
    }
  });
  // The new links precede the button in tab order. Continue at the first one.
  more.addEventListener('click', () => renderBatch()?.focus());
  input.addEventListener('input', filter);
  category.addEventListener('change', filter);
  resource.addEventListener('change', filter);
  controls.querySelector(':scope > button').addEventListener('click', () => {
    input.value = '';
    category.value = '';
    resource.value = '';
    window.UJNSelects?.(controls);
    filter();
    input.focus();
  });
  load();
})();
