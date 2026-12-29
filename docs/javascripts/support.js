import { preference } from './arrival.js?v=20261229-1';

const modes = {
  repair: {
    title: '报修说明', label: '设施报修',
    location: '如 学 12 一层东侧走廊',
    categories: [
      ['给排水', '如 今天 17 点发现水龙头关不紧，一直滴水。'],
      ['用电照明', '如 昨晚开始，东侧两盏灯不亮，其余正常。'],
      ['门窗家具', '如 今早发现右侧窗户无法关严，锁扣松动。'],
      ['空调', '如 下午 2 点开启后有异响，已停止使用。'],
      ['其他', '写明时间、具体设备和影响范围。'],
    ],
  },
  network: {
    title: '故障说明', label: '校园网报障',
    location: '如 第 10 教学楼 302 室',
    categories: [
      ['无法连接', '如 10 点起，手机在教室内搜不到 Ujn-Campus，同学也遇到了。'],
      ['登录失败', '如 今天 9 点，电脑连接后未弹出认证页面，重新连接后仍然如此。'],
      ['频繁掉线', '如 从下午 3 点开始，手机每隔十分钟会掉线一次。'],
      ['其他', '写明时间、网络名称、设备类型、报错和已尝试的步骤。'],
    ],
  },
};

const campuses = { main: '主校区', shungeng: '舜耕校区' };
const defaults = campus => ({ campus, category: 0, place: '', description: '' });

export function compose(mode, draft) {
  const issue = draft.description.trim();
  const place = draft.place.trim();
  if (!issue && !place) return '';
  const type = modes[mode].categories[draft.category][0];
  return ['【' + modes[mode].label + '】' + type, campuses[draft.campus] + (place ? ' · ' + place : ''), issue]
    .filter(Boolean).join('\n');
}

for (const event of ['hashchange', 'ujn-fragment', 'online', 'offline']) {
  window.addEventListener(event, () => {
    const root = document.querySelector('[data-ujn-support]');
    root?.dispatchEvent(new Event(event === 'online' || event === 'offline' ? 'supportonline' : 'supportlocation'));
  });
}

export function mount(root, createView) {
  if (!root?.isConnected || root.dataset.supportReady) return;
  const links = [...root.querySelectorAll('.support-nav a')];
  const panels = [...root.querySelectorAll('.support-panel')];
  const composer = root.querySelector('[data-composer]');
  const place = root.querySelector('[data-draft-place]');
  const description = root.querySelector('[data-draft-description]');
  const preview = root.querySelector('[data-draft-preview]');
  const categories = root.querySelector('[data-draft-categories]');
  const status = root.querySelector('[data-draft-status]');
  const copy = root.querySelector('[data-draft-copy]');
  const defaultCampus = preference.read()[0] || 'main';
  const drafts = { repair: defaults(defaultCampus), network: defaults(defaultCampus) };
  const view = createView?.({
    root, composer, drafts, defaults, modes, campuses, compose,
    hint: composer.querySelector('.support-note').textContent,
    placeLimit: place.maxLength, detailLimit: description.maxLength,
    markCampus(value) {
      for (const row of root.querySelectorAll('[data-service-campus]')) {
        row.classList.toggle('current', row.dataset.serviceCampus === value);
      }
    },
  });
  let mode;
  let revision = 0;

  function draw() {
    const draft = drafts[mode];
    if (!draft) return;
    const spec = modes[mode];
    composer.querySelector('h2').textContent = '整理' + spec.title;
    place.value = draft.place;
    place.placeholder = spec.location;
    description.value = draft.description;
    for (const input of composer.querySelectorAll('[name="support-campus"]')) input.checked = input.value === draft.campus;
    categories.replaceChildren(...spec.categories.map(([name], i) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.name = 'support-category';
      input.type = 'radio';
      input.autocomplete = 'off';
      input.value = String(i);
      input.checked = draft.category === i;
      const text = document.createElement('span');
      text.textContent = name;
      label.append(input, text);
      return label;
    }));
    update();
  }

  function update() {
    if (!drafts[mode]) return;
    const current = drafts[mode];
    current.campus = composer.querySelector('[name="support-campus"]:checked').value;
    current.category = Number(categories.querySelector('input:checked').value);
    current.place = place.value;
    current.description = description.value;
    description.placeholder = modes[mode].categories[current.category][1];
    preview.value = compose(mode, current);
    preview.placeholder = '填写位置和现象后，可在这里核对要复制的文字。';
    status.textContent = '';
    place.removeAttribute('aria-invalid');
    description.removeAttribute('aria-invalid');
    for (const row of root.querySelectorAll('[data-service-campus]')) {
      row.classList.toggle('current', row.dataset.serviceCampus === current.campus);
    }
    copy.disabled = false;
    revision++;
  }

  function show(name) {
    if (!panels.some(panel => panel.id === name)) name = 'repair';
    if (name === mode) return;
    mode = name;
    revision++;
    for (const link of links) {
      if (link.hash === '#' + name) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    for (const panel of panels) panel.hidden = panel.id !== name;
    composer.hidden = !drafts[name];
    if (view) view.show(name);
    else draw();
  }

  function locationChanged() {
    const name = location.hash.slice(1);
    show(name);
    // 首次打开时浏览器可能已经滚到了未折叠的静态正文。面板折叠后按新布局定位，
    // 保留分类导航和标题。普通编辑或点选表单不会触发定位。
    const target = panels.find(panel => panel.id === name);
    if (target && root.querySelector('.support-nav').getBoundingClientRect().top < 60) {
      target.scrollIntoView?.({ block: 'start' });
    }
  }
  root.addEventListener('supportlocation', locationChanged);
  for (const link of links) {
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      history.replaceState(history.state, '', link.hash);
      show(link.hash.slice(1));
    });
  }
  for (const button of root.querySelectorAll('[data-write]')) {
    button.hidden = false;
    button.addEventListener('click', () => {
      if (view) return view.focus();
      const field = place.value.trim() ? description : place;
      field.focus({ preventScroll: true });
      composer.scrollIntoView({ block: 'nearest' });
    });
  }
  for (const tel of root.querySelectorAll('.support-numbers a[href^="tel:"]')) {
    window.UJNDirectory?.addCopy?.(tel, tel);
  }
  const online = () => { root.querySelector('[data-support-offline]').hidden = navigator.onLine !== false; };
  root.addEventListener('supportonline', online);
  if (view) {
    root.dataset.supportReady = 'true';
    online();
    locationChanged();
    return;
  }
  composer.addEventListener('input', update);
  composer.querySelector('[data-draft-clear]').addEventListener('click', () => {
    drafts[mode] = defaults(drafts[mode].campus);
    draw();
    place.focus();
    status.textContent = '本项说明已清空。';
  });
  copy.addEventListener('click', async () => {
    const field = !place.value.trim() ? place : !description.value.trim() ? description : null;
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      status.textContent = field === place ? '请先填写具体位置。' : '请补充故障现象。';
      return;
    }
    // 切换问题或修改草稿后，不让上一次复制的结果影响新内容。
    const id = ++revision;
    copy.disabled = true;
    try {
      await navigator.clipboard.writeText(preview.value);
      if (id !== revision || !root.isConnected) return;
      status.textContent = mode === 'repair' ? '说明已复制，尚未提交。请到学校报修页粘贴并提交。' : '说明已复制。请联系所在校区的网络运维人员。';
    } catch {
      if (id !== revision || !root.isConnected) return;
      preview.focus();
      preview.select();
      status.textContent = '无法自动复制。请手动复制上方选中的说明。';
    } finally {
      if (id === revision) copy.disabled = false;
    }
  });
  root.dataset.supportReady = 'true';
  online();
  locationChanged();
}
