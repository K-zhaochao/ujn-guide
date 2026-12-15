/* Material re-executes this page-local script on instant navigation. */
(function () {
  'use strict';

  const root = document.querySelector('[data-ujn-library]');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = 'true';

  const origin = 'https://济大资料.cc';
  const controls = root.querySelector('[role=search]');
  const input = controls.querySelector('input');
  const status = root.querySelector('[role=status]');
  const retry = root.querySelector('.ujn-library__retry');
  const results = root.querySelector('.ujn-library__results');
  const more = root.querySelector('.ujn-library__more');
  const batchSize = 24;
  const normalize = value => value.normalize('NFKC').replace(/\s/g, '').toLowerCase();
  let courses;
  let query;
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
      return { id, name, category, papers, questions, files, terms: [name, ...aliases].map(normalize) };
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
    const category = document.createElement('small');
    category.textContent = course.category;
    const counts = document.createElement('small');
    counts.textContent = course.papers + ' 套试卷 · ' + course.questions + ' 道题 · ' + course.files + ' 个文件';
    const action = document.createElement('span');
    action.textContent = '打开 ↗';
    link.append(title, category, counts, action);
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
    const total = (query ? '找到 ' : '共收录 ') + matches.length + ' 门课程';
    status.textContent = !matches.length ? '没有匹配的课程，试试其他名称，或到下方交流群询问。'
      : remaining ? total + '，已显示 ' + shown + ' 门' : total;
    return batch[0];
  }

  function filter() {
    const nextQuery = normalize(input.value);
    if (!courses || nextQuery === query) return;
    query = nextQuery;
    matches = query ? courses.filter(course => course.terms.some(term => term.includes(query))) : courses;
    shown = 0;
    renderBatch();
  }

  async function load() {
    retry.hidden = true;
    status.textContent = '正在加载课程目录…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(origin + '/data/campus.json', {
        credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
        cache: 'no-cache', signal: controller.signal,
      });
      if (!response.ok) throw Error();
      courses = catalogue(await response.json());
      if (!root.isConnected) return;
      filter();
      controls.hidden = false;
      root.querySelector('.ujn-library__title small').hidden = false;
    } catch {
      if (!root.isConnected) return;
      status.textContent = '暂时无法加载课程目录。请稍后重试，或先加入下方的 QQ 群查找资料。';
      retry.hidden = false;
    } finally {
      clearTimeout(timeout);
    }
  }

  retry.addEventListener('click', async () => {
    await load();
    if (root.isConnected && (document.activeElement === document.body || document.activeElement === retry)) {
      (retry.hidden ? input : retry).focus();
    }
  });
  // The new links precede the button in tab order. Continue at the first one.
  more.addEventListener('click', () => renderBatch()?.focus());
  input.addEventListener('input', filter);
  controls.querySelector('button').addEventListener('click', () => {
    input.value = '';
    filter();
    input.focus();
  });
  load();
})();
