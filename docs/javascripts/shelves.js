/* 馆藏地以学校查询结果为准。只匹配分类、房间与学科，不发送读者输入。 */
const guide = new URL('site-guide/main-campus/library-shelves/', new URL('../', import.meta.url));
const clean = value => value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
const numbers = '〇一二三四五六七八';
let pending;

function classify(query) {
  const value = clean(query)
    .replace(/^(?:济南大学|济大)?(?:主校区|西校区)?(?:图书馆)?/, '')
    .replace(/^(?:找书|索书号|中图分类号|分类号|馆藏位置|图书馆藏)[:：]?/, '')
    .replace(/(?:的?书籍?|类图书|类|图书)?(?:放?在(?:哪里|哪儿|哪|几楼|哪层|几层)|去哪找|怎么找|在哪个阅览室)?[?？]?$/, '');
  if (!value) return null;
  const floor = value.match(/^([2-8二三四五六七八])(?:层|楼|f)([东西])?$/);
  if (floor) return { floor: Number(floor[1]) || numbers.indexOf(floor[1]), side: floor[2] || '' };
  const room = value.match(/^([2-8]\d\d)(?:室|号)?$/);
  if (room) return { number: room[1] };
  // I 分散在两层，T 分散在四层。只有单字母时展示所有候选阅览室。
  const mark = value.match(/^([a-z]{1,2})(\d[\d.]*[a-z0-9]*)?(?:[/:+\-][a-z0-9.:/\-]+)?$/i);
  if (mark) {
    const code = mark[1].toUpperCase();
    if (!mark[2] && ['I', 'T'].includes(code)) return { prefix: code };
    if (code === 'I') return { code: code + mark[2][0] };
    return { code };
  }
  return { word: value };
}

export function findShelves(rooms, query) {
  const filter = classify(query);
  if (!filter) return [];
  return rooms.filter(room => {
    if (filter.floor) return room.number[0] === String(filter.floor) && room.label.includes(filter.side);
    if (filter.number) return room.number === filter.number;
    if (filter.prefix) return room.codes.some(code => code.startsWith(filter.prefix));
    if (filter.code) return room.codes.includes(filter.code);
    return [room.title, ...room.words].some(word => clean(word).includes(filter.word));
  });
}

function index() {
  if (!pending) {
    pending = fetch(new URL('rooms.json', guide)).then(async response => {
      if (!response.ok) throw new Error('未能读取馆藏楼层索引');
      return response.json();
    }).catch(error => {
      pending = undefined;
      throw error;
    });
  }
  return pending;
}

export async function roomShortcuts(query) {
  const key = clean(query);
  const general = { label: '找书', title: '主校区图书馆 · 按索书号找阅览室', url: guide.href, area: '地点' };
  if (/^(?:主校区|西校区)?(?:图书馆)?(?:找书|怎么找书|借书|索书号|中图分类号|分类号|馆藏|馆藏分布图?|阅览室|图书阅览室|找阅览室)$/.test(key)) {
    return [general];
  }
  // “图书馆电话”“图书馆约座”等留给通讯录或约座入口。
  const parsed = classify(key);
  if (!parsed || (parsed.word && !/(?:书$|书在|书籍|在哪|几楼|找书|阅览室|图书馆(?:高数|计算机|英语|文学|小说|期刊|经济|数学|物理|化学))/.test(key))) return [];
  const rooms = findShelves(await index(), key);
  if (rooms.length > 3) return [general];
  return rooms.map(room => ({
    label: '主校区图书馆', area: '地点', title: room.label + ' · ' + room.title,
    url: new URL('#shelf-' + room.number, guide).href,
  }));
}

for (const event of ['hashchange', 'ujn-fragment']) {
  window.addEventListener(event, () => {
    document.querySelector('[data-ujn-shelves]')?.dispatchEvent(new Event('shelflocation'));
  });
}

export function mount(root, createView) {
  if (!root?.isConnected || root.dataset.shelvesMounted) return;
  const get = key => root.querySelector('[data-shelf-' + key + ']');
  const input = get('query');
  const clear = get('clear');
  const levels = [...root.querySelectorAll('.shelf-level')];
  const chips = [...root.querySelectorAll('.shelf-chips button')];
  const rooms = [...root.querySelectorAll('article[data-shelf]')].map(node => ({
    node, number: node.dataset.shelf, label: node.querySelector('h2').textContent,
    title: node.querySelector('p').textContent, words: node.dataset.words.split(' '),
    codes: node.dataset.codes.split(' ').filter(Boolean),
  }));

  function show(value, fromAddress = false) {
    const query = clean(value);
    const visible = query ? findShelves(rooms, query) : rooms;
    const current = visible.length === 1 ? visible[0] : undefined;
    for (const room of rooms) {
      room.node.hidden = !visible.includes(room);
      if (room === current) room.node.setAttribute('aria-current', 'location');
      else room.node.removeAttribute('aria-current');
    }
    for (const level of levels) level.hidden = !level.querySelector('article:not([hidden])');
    if (input.isConnected) for (const item of chips) item.setAttribute('aria-pressed', String(query === clean(item.textContent)));
    get('status').textContent = !query ? '共 ' + rooms.length + ' 间 · 可收藏常去的阅览室' :
      !visible.length ? '没有匹配的阅览室' : visible.length === 1 ? '找到 ' + current.label :
        '找到 ' + visible.length + ' 间，请按分类号核对馆藏地';
    get('empty').hidden = visible.length !== 0;
    if (input.isConnected) clear.hidden = !query;
    if (!fromAddress && (query || location.hash.startsWith('#shelf-'))) {
      // 分享链接里只保留公开房号，完整索书号和输入内容不进入历史记录。
      const url = location.pathname + location.search + (current ? '#shelf-' + current.number : '');
      if (url !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', url);
    }
  }

  function fromLocation() {
    const current = rooms.find(room => location.hash === '#shelf-' + room.number);
    input.value = current?.number || '';
    show(input.value, true);
    if (current) current.node.scrollIntoView({ block: 'center' });
  }

  function reset() {
    input.value = '';
    show('');
    input.focus();
  }
  if (createView?.({ rooms, root, show, clean })) {
    get('controls').hidden = false;
    root.dataset.shelvesMounted = 'true';
    return;
  }
  let composing = false;
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => {
    composing = false;
    show(input.value);
  });
  input.addEventListener('input', () => { if (!composing) show(input.value); });
  input.addEventListener('keydown', event => {
    if (composing || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      // 交给结果标题接收焦点，收起手机软键盘，Tab 可继续收藏或清空。
      const first = root.querySelector('[data-shelf]:not([hidden]) h2') || get('reset');
      if (first.tagName === 'H2') first.tabIndex = -1;
      first.focus({ preventScroll: true });
      first.scrollIntoView({ block: 'center' });
      return;
    }
    if (event.key === 'Escape' && input.value) {
      event.preventDefault();
      event.stopPropagation();
      reset();
    }
  });
  for (const item of chips) item.addEventListener('click', () => {
    input.value = input.value === item.textContent ? '' : item.textContent;
    show(input.value);
  });
  get('clear').addEventListener('click', reset);
  get('reset').addEventListener('click', reset);
  root.addEventListener('shelflocation', fromLocation);
  get('controls').hidden = false;
  root.dataset.shelvesMounted = 'true';
  fromLocation();
}
