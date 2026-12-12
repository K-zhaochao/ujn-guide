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
  const normalize = value => value.normalize('NFKC').replace(/\s/g, '').toLowerCase();
  let courses;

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
    return link;
  }

  function filter() {
    const query = normalize(input.value);
    const matches = query ? courses.filter(course => course.terms.some(term => term.includes(query))) : courses;
    status.textContent = !query ? '共收录 ' + courses.length + ' 门课程'
      : matches.length ? '找到 ' + matches.length + ' 门课程'
      : '没有匹配的课程，试试其他名称，或到下方交流群询问。';
    results.replaceChildren(...matches.map(card));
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

  retry.addEventListener('click', load);
  input.addEventListener('input', filter);
  controls.querySelector('button').addEventListener('click', () => {
    input.value = '';
    filter();
    input.focus();
  });
  load();
})();
