import { mapPoints, filterPoints } from './campus-index.js?v=20261229-1';
import { roomQuery } from './room-index.js?v=20261226-1';
import { element } from './personal.js?v=20261226-1';

// 图上仅绘制当前比例下有空间的地名。下方列表仍能访问全部地点。
const maps = {
  main: { width: 2400, height: 1234, popular: ['library', 't10', 'hospital', 'express', 'se', 'bridge', 'c1', 'c8', 'track', 'c9', 'south-track', 't11'] },
  shungeng: { width: 1600, height: 788, popular: ['library', 'arts', 'business', 'hotel', 'hospital', 'express', 'c6', 'c7', 'gym', 'track'] },
};
const groups = ['常用', '教学', '生活', '餐饮', '公寓', '运动'];

// 从本页收藏夹切换地点时浏览器只更新片段，不一定重新加载正文。
for (const type of ['hashchange', 'ujn-fragment']) {
  window.addEventListener(type, () => {
    document.querySelector('[data-campus-map]')?.dispatchEvent(new Event('ujn-maplocation'));
  });
}

export function visibleLabels(rects, gap = 5) {
  const visible = [];
  for (const rect of rects) {
    if (!visible.some(other => rect.left < other.right + gap && other.left < rect.right + gap &&
        rect.top < other.bottom + gap && other.top < rect.bottom + gap)) visible.push(rect);
  }
  return new Set(visible.map(item => item.id));
}

const abbreviated = label => label.replace(/^第(\d+)教学楼$/, '$1教').replace(/^第(\d+)食堂$/, '$1食堂');

export async function mount(root, createControls) {
  if (!root?.isConnected || root.dataset.mounted) return;
  root.dataset.mounted = 'true';
  const get = selector => root.querySelector(selector);
  const state = get('[data-map-state]');
  let data;
  try {
    data = await mapPoints();
    if (!data.length) throw new Error('地图索引为空');
  } catch {
    if (root.isConnected) state.textContent = '暂时载入不了地点。请刷新重试，或直接打开下方的校区原图。';
    delete root.dataset.mounted;
    return;
  }
  if (!root.isConnected) return;
  state.hidden = true;
  get('[data-map-interactive]').hidden = false;
  const frame = get('.map-frame');
  const viewport = get('.map-viewport');
  const layer = get('.map-layer');
  const list = get('.map-results');
  const input = get('input');
  const status = get('[data-map-count]');
  const reset = get('[data-map-clear]');
  const detail = get('[data-map-detail]');
  const zoomIn = get('[data-zoom=in]');
  const zoomOut = get('[data-zoom=out]');
  const campuses = root.querySelectorAll('[data-campus]');
  const pins = new Map();
  let term = '';
  const controls = createControls?.({
    root, frame, viewport, groups, select, changeCampus, changeGroup, search, submit,
    campuses: [...campuses].map(button => ({ id: button.dataset.campus, label: button.textContent })),
    center() { if (root.isConnected) scale(width); },
  });

  let campus, points, popular, active, group, hits, width;
  const minWidth = () => Math.min(viewport.clientWidth, viewport.clientHeight * maps[campus].width / maps[campus].height);
  const maxWidth = () => maps[campus].width * 2;
  const defaultWidth = () => Math.max(minWidth(), maps[campus].width * (viewport.clientWidth < 500 ? .61 : .83));

  function draw() {
    // 先统一写样式，再一次性读取实际文字宽度，避免每个标签触发布局。
    for (const [point, pin] of pins) {
      pin.setAttribute('aria-pressed', String(active === point));
      const name = active === point ? point.name : abbreviated(point.name);
      pin.textContent = name;
      pin.setAttribute('aria-label', name === point.name ? name : name + '，' + point.name);
    }
    const order = [...new Set([active, ...(group === '常用' && !term ? [] : hits), ...popular, ...points])];
    const height = width * maps[campus].height / maps[campus].width;
    const rects = order.map(point => {
      const pin = pins.get(point);
      const x = point.x * width;
      const y = point.y * height;
      const w = pin.offsetWidth, h = pin.offsetHeight;
      const left = x - w / 2;
      const top = y - (point === active ? h + 12 : h / 2);
      return { id: point.id, left, top, right: left + w, bottom: top + h };
    });
    const visible = visibleLabels(rects);
    for (const [point, pin] of pins) pin.style.visibility = visible.has(point.id) ? 'visible' : 'hidden';
  }

  function scale(size, center = active) {
    width = Math.min(maxWidth(), Math.max(minWidth(), size));
    layer.style.width = width + 'px';
    const height = width * maps[campus].height / maps[campus].width;
    layer.style.height = height + 'px';
    layer.style.setProperty('--layer-height', height + 'px');
    zoomOut.disabled = width <= minWidth() + 1;
    zoomIn.disabled = width >= maxWidth() - 1;
    viewport.scrollLeft = center.x * width - viewport.clientWidth / 2;
    viewport.scrollTop = center.y * height - viewport.clientHeight / 2;
    draw();
  }

  function zoom(factor) {
    const x = layer.offsetWidth <= viewport.clientWidth ? .5 : (viewport.scrollLeft + viewport.clientWidth / 2) / layer.offsetWidth;
    const y = layer.offsetHeight <= viewport.clientHeight ? .5 : (viewport.scrollTop + viewport.clientHeight / 2) / layer.offsetHeight;
    scale(width * factor, { x, y });
  }

  function updateDetail() {
    const indoor = active.id === 'main-t10';
    const target = indoor && roomQuery(term);
    const text = indoor ? '找教室' : active.photo ? '看实拍' : '看详情';
    detail.href = active.detail + (target ? '#' + target.fragment : '');
    const label = detail.querySelector('span');
    if (label) label.textContent = text;
    detail.setAttribute('aria-label', text + '，' + active.campus + active.name + (target ? ' ' + target.title : ''));
  }

  function select(point, { updateAddress = true, fromList = false } = {}) {
    active = point;
    updateDetail();
    get('[data-map-current]').textContent = point.campus + ' · ' + point.name;
    if (controls) controls.select(point);
    else for (const item of list.querySelectorAll('button')) item.setAttribute('aria-pressed', String(item.dataset.location === point.id));
    scale(Math.max(defaultWidth(), width || 0));
    if (updateAddress) {
      // 地址仅包含公开的地点编号，便于分享，不记录输入的搜索词。
      history.replaceState(history.state, '', location.pathname + location.search + '#' + point.id);
    }
    const fragment = location.hash.slice(1);
    root.dataset.bookmark = fragment === point.id ? point.id : fragment === campus ? campus : '';
    root.dataset.bookmarkTitle = fragment === point.id ? point.name + ' · ' + point.campus : point.campus;
    root.dispatchEvent(new Event('ujn-mapselect', { bubbles: true }));
    if (fromList && frame.getBoundingClientRect().top < 70) frame.scrollIntoView({ block: 'start' });
  }

  function changeGroup(name) {
    term = '';
    group = name;
    renderResults();
    draw();
  }

  const choices = !controls && groups.map(name => {
    const button = element('button', '', name);
    button.type = 'button';
    button.addEventListener('click', () => changeGroup(name));
    get('.map-groups').append(button);
    return button;
  });

  function renderResults() {
    const query = term.trim();
    hits = query ? filterPoints(points, query) : group === '常用' ? popular : points.filter(p => p.group === group);
    if (active) updateDetail();
    status.hidden = !query;
    status.textContent = !query ? '' : hits.length
      ? '找到 ' + hits.length + ' 处，点选下方地点可在地图上查看。'
      : '当前校区没有匹配地点。试试切换校区或搜索楼号。';
    if (controls) {
      const other = query && !hits.length && filterPoints(data.filter(point => !points.includes(point)), query);
      controls.results({ campus, hits, group, term, other: other?.length || 0 });
      return;
    }
    if (input.value !== term) input.value = term;
    reset.hidden = !term;
    choices.forEach(button => button.setAttribute('aria-pressed', String(!query && button.textContent === group)));
    list.replaceChildren(...hits.map(point => {
      const button = element('button', '', point.name);
      button.type = 'button';
      button.dataset.location = point.id;
      button.setAttribute('aria-pressed', String(active === point));
      button.addEventListener('click', () => select(point, { fromList: true }));
      return button;
    }));
  }

  function changeCampus(code, id, updateAddress = true) {
    campus = code;
    points = data.filter(item => item.id.startsWith(code + '-'));
    popular = maps[code].popular.map(key => points.find(p => p.id === code + '-' + key)).filter(Boolean);
    const selected = points.find(p => p.id === id) || popular[0] || points[0];
    group = popular.includes(selected) ? '常用' : selected.group;
    if (!controls) {
      for (const button of campuses) button.setAttribute('aria-pressed', String(code === button.dataset.campus));
      input.placeholder = code === 'main' ? '搜十教、学12、校医院…' : '搜文史楼、学8、六食堂…';
    }
    layer.dataset.plan = code;
    pins.clear();
    layer.replaceChildren(...points.map(point => {
      const button = element('button', 'map-spot');
      button.type = 'button';
      button.tabIndex = -1; // 键盘使用同一数据生成的完整列表，不依赖地图当前缩放比例。
      button.dataset.group = point.group;
      button.style.left = point.x * 100 + '%';
      button.style.top = point.y * 100 + '%';
      button.addEventListener('click', () => {
        term = '';
        group = popular.includes(point) ? '常用' : point.group;
        renderResults();
        select(point);
      });
      pins.set(point, button);
      return button;
    }));
    width = defaultWidth();
    renderResults();
    select(term.trim() && hits.length ? hits[0] : selected, { updateAddress });
  }

  function search(value) {
    term = value;
    renderResults();
    if (hits.length && term.trim()) select(hits[0]);
    else draw();
  }
  function submit() {
    if (!hits.length) return;
    select(hits[0]);
    viewport.focus({ preventScroll: true });
  }
  if (!controls) {
    for (const button of campuses) {
      button.addEventListener('click', () => {
        if (campus !== button.dataset.campus) changeCampus(button.dataset.campus);
      });
    }
    input.addEventListener('input', event => { if (!event.isComposing) search(input.value); });
    input.addEventListener('compositionend', () => search(input.value));
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229 && hits.length) {
        event.preventDefault();
        submit();
      }
    });
    reset.addEventListener('click', () => { search(''); input.focus(); });
  }
  get('[data-center]').addEventListener('click', () => select(active));
  get('[data-zoom=fit]').addEventListener('click', () => scale(minWidth()));
  zoomIn.addEventListener('click', () => zoom(1.45));
  zoomOut.addEventListener('click', () => zoom(1 / 1.45));
  viewport.addEventListener('keydown', event => {
    if (event.key === '+' || event.key === '=') zoom(1.45);
    else if (event.key === '-') zoom(1 / 1.45);
    else if (event.key === 'Home') select(active);
    else return;
    event.preventDefault();
  });

  // 触屏使用浏览器原生双向滚动。鼠标拖动超过阈值后才接管，保留标记点击。
  let drag;
  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
  });
  viewport.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId || !event.buttons) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!viewport.hasPointerCapture(drag.id) && Math.hypot(dx, dy) < 4) return;
    viewport.setPointerCapture(drag.id);
    viewport.scrollLeft = drag.left - dx;
    viewport.scrollTop = drag.top - dy;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    viewport.addEventListener(type, () => { drag = null; });
  }
  function fromAddress() {
    const id = location.hash.slice(1);
    if (id && id === active?.id) return;
    term = '';
    changeCampus(/^shungeng(?:-|$)/.test(id) ? 'shungeng' : 'main', id, false);
  }
  root.addEventListener('ujn-maplocation', fromAddress);
  fromAddress();
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      if (root.isConnected) scale(width);
      else observer.disconnect();
    });
    observer.observe(viewport);
  }
}
