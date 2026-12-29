import { element, icon } from './personal.js?v=20261226-1';
import { floors, locate, positionOf, roomQuery } from './room-index.js?v=20261226-1';

const floorNumber = floor => floor + ' 楼';
const mapURL = new URL('../site-guide/map/#main-t10', import.meta.url).href;

function cell(grid, node, col, row, cols = 1, rows = 1) {
  node.style.gridArea = [row, col, 'span ' + rows, 'span ' + cols].join(' / ');
  grid.append(node);
  return node;
}

function draw(grid, floor) {
  const data = floors[floor - 1];
  const fragment = document.createDocumentFragment();
  function feature(cls, label, ...rect) {
    const node = cell(fragment, element('span', 'room-' + cls, label), ...rect);
    if (!label) node.setAttribute('aria-hidden', 'true');
    return node;
  }
  const stair = (col, row) => {
    const item = feature('stairs', '', col, row);
    if (col === 11 && row === 1) item.classList.add('room-corner');
    item.title = '楼梯';
  };

  // 两个错开的楼区与中间的连廊。与位置说明使用同一组列和行，避免在窄屏重新排号。
  feature('wing', '', 1, 3, 5, 9);
  feature('wing', '', 7, 1, 5, 9);
  feature('bridge', '', 5, 4, 3);
  feature('bridge', '', 5, 8, 3);
  const garden = floor === 1 ? '花园' : '';
  feature('yard', garden, 2, 6, 3, 4);
  feature('yard', garden, 8, 3, 3, 4);

  const heading = feature('level', '', 1, 1, 5);
  heading.append(element('b', '', floor + 'F'), element('span', '', '楼层示意图'));
  for (const col of [1, 5]) {
    stair(col, 3);
    stair(col, 11);
  }
  stair(7, 1);
  stair(11, 1);
  stair(7, 9);
  if (floor !== 1) stair(11, 9);
  feature('wc', 'WC', 1, 5).title = '卫生间（含无障碍卫生间）';
  feature('wc', 'WC', 7, 7).title = '卫生间';
  const corner = feature('wc', 'WC', 11, 1);
  corner.classList.add('room-corner');
  corner.title = '卫生间';

  if (floor === 1) {
    feature('door', '北门', 6, 3);
    feature('door', '南门', 6, 10);
    feature('garage', '车库', 8, 9, 3);
  }
  if (floor === 2) feature('door', '东门', 11, 8);
  const legend = feature('legend', '楼梯', 6, 11, 6);
  legend.prepend(element('span', 'room-stairs'));
  legend.append(element('span', 'room-wc', 'WC'), '卫生间');

  for (const { id, label, col, row, span } of data) {
    const button = element('button', 'room-unit', span === 1 ? id : label);
    button.dataset.room = id;
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.title = label;
    if (span > 1) button.classList.add('room-tall');
    cell(fragment, button, col, row, 1, span);
  }
  grid.dataset.level = floor;
  grid.setAttribute('aria-label', floorNumber(floor) + '门牌示意图');
  grid.replaceChildren(fragment);
}

// 课表里的预览也使用同一份图，不把课程、教室或时间写入地址。
export function showRoom(board, target, message = '') {
  const grid = board.querySelector('.room-grid');
  const { floor, room } = target;
  if (Number(grid.dataset.level) !== floor) draw(grid, floor);
  for (const button of grid.querySelectorAll('[data-room]')) {
    button.setAttribute('aria-pressed', String(button.dataset.room === room?.id));
  }
  const info = board.querySelector('.room-info');
  const heading = room ? floorNumber(floor) + ' · ' + room.label : floorNumber(floor);
  const hint = message || (room ? positionOf(target) : '点选图上的门牌，查看相对位置');
  info.replaceChildren(icon('place'), element('strong', '', heading), element('span', '', hint));
}

function fromAddress() {
  const token = location.hash.slice(1);
  if (/^floor-[1-6]$/.test(token)) return locate(Number(token.at(-1)));
  if (!/^room-(?:[1-6]\d\d|art-lab|hall-5)$/.test(token)) return null;
  return roomQuery(token.slice(5), true);
}

for (const type of ['hashchange', 'ujn-fragment']) {
  window.addEventListener(type, () => {
    document.querySelector('[data-room-plan]')?.dispatchEvent(new Event('ujn-roomlocation'));
  });
}

export function mount(root, createControls) {
  if (!root?.isConnected || root.dataset.ready) return;
  root.dataset.ready = 'true';
  const get = selector => root.querySelector(selector);
  const input = get('input');
  const clear = get('[data-room-reset]');
  const original = get('[data-floor-photo]');
  const page = root.closest('.ujn-page');
  get('[data-room-campus]').href = mapURL;
  let current;
  const controls = createControls?.({
    root, floors, search, choose(floor, id) { select(locate(floor, id)); },
  });
  const tabs = !controls && floors.map((_, index) => {
    const tab = element('button', '', (index + 1) + '楼');
    tab.type = 'button';
    tab.dataset.floor = index + 1;
    tab.addEventListener('click', () => select(locate(index + 1)));
    get('.room-floors').append(tab);
    return tab;
  });

  function select(target, { address = true, typed = false, message = '' } = {}) {
    current = target;
    const { floor, room, fragment } = target;
    const number = room && /^\d+$/.test(room.id) ? room.id : '';
    if (controls) controls.update(target, typed ? null : number);
    else {
      if (!typed) input.value = number;
      clear.hidden = !input.value;
    }
    const source = page.querySelector('img[alt="第10教学楼' + floor + '楼"]')?.closest('a.glightbox');
    original.hidden = !source;
    if (source) {
      original.href = source.href;
      original.setAttribute('aria-label', '本层原图，查看第 ' + floor + ' 楼');
    }
    if (tabs) tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i + 1 === floor)));
    showRoom(root, target, message);
    if (address && location.hash !== '#' + fragment) {
      history.replaceState(history.state, '', location.pathname + location.search + '#' + fragment);
    }
    root.dataset.bookmark = location.hash === '#' + fragment ? fragment : '';
    root.dataset.bookmarkTitle = target.title;
    root.dispatchEvent(new Event('ujn-mapselect', { bubbles: true }));
  }

  function search(final, value = input.value) {
    const text = value.normalize('NFKC').trim();
    const hit = roomQuery(text, true);
    if (hit) {
      select(hit, { typed: !final });
      return;
    }
    const floor = /^[1-6]/.test(text) ? Number(text[0]) : current.floor;
    const partial = /^\d{1,2}$/.test(text) && !final;
    const message = !text ? '' : partial ? '继续输入三位门牌号' : '原图未标出该门牌，请核对楼号或查看原图';
    select(locate(floor), { typed: true, message });
  }

  function openTarget() {
    const target = fromAddress();
    if (!target && location.hash) return;
    select(target || locate(1), { address: false });
    if (target) root.scrollIntoView({ block: 'start' });
  }
  if (!controls) {
    get('form').addEventListener('submit', event => {
      event.preventDefault();
      search(true);
      input.blur();
    });
    clear.addEventListener('click', () => {
      select(locate(current.floor));
      input.focus();
    });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', event => { if (!event.isComposing) search(false); });
    input.addEventListener('compositionend', () => search(false));
  }
  get('.room-grid').addEventListener('click', event => {
    const button = event.target.closest('[data-room]');
    if (button) select(locate(current.floor, button.dataset.room));
  });
  root.addEventListener('ujn-roomlocation', openTarget);
  root.hidden = false;
  select(fromAddress() || locate(1), { address: false });
}

// 从课表打开时只预览这节课所在楼层。关掉弹窗即可回到刚才的日程。
export function preview(dialog, target) {
  const origin = dialog.querySelector('[data-room-origin]');
  const grid = dialog.querySelector('.room-grid');
  const focus = () => {
    showRoom(dialog, target);
    origin.textContent = '回到 ' + target.room.label;
    origin.disabled = true;
  };
  grid.onclick = event => {
    const button = event.target.closest('[data-room]');
    if (!button) return;
    const hit = locate(target.floor, button.dataset.room);
    showRoom(dialog, hit);
    origin.disabled = hit.room.id === target.room.id;
  };
  origin.onclick = () => {
    focus();
    grid.querySelector('[aria-pressed=true]').focus();
  };
  focus();
  dialog.showModal();
  dialog.scrollTop = 0;
}
