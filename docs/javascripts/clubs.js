// 仅在进入社团页或搜索相关关键词时取本站生成的名单。保留原名，不推断注册或招新状态。
const root = new URL('clubs/', new URL('../', import.meta.url));
let pending;

export function directory() {
  return pending ||= fetch(new URL('finder.json', root)).then(async response => {
    if (!response.ok) throw new Error('无法读取社团目录');
    const rows = await response.json();
    if (!Array.isArray(rows) || !rows.length || rows.some(row =>
      !/^club-[a-f0-9]{12}$/.test(row?.id) || typeof row.name !== 'string' ||
      !Array.isArray(row.entries) || !row.entries.length || row.entries.some(entry =>
        typeof entry?.campus !== 'string' || typeof entry.group !== 'string' ||
        !/^entry-[a-f0-9]{12}$/.test(entry.anchor)))) throw new Error('社团目录格式错误');
    return rows;
  }).catch(error => {
    pending = null;
    throw error;
  });
}

const normalize = text => text.normalize('NFKC').toLowerCase().trim();
const aliases = new Map([
  ['学生会', '校学生会 校会'], ['青年通讯社', '清泉 新媒体'],
  ['社团联合会', '社联 学生社团联合会'], ['青年志愿者联合会', '青志联 青协'],
  ['大学生创新创业服务中心', '校科创 挑战杯 大创'],
  ['天行健跑步协会', '跑团 跑步社'], ['行者自行车协会', '骑行 单车'],
  ['幻坊动漫社', '二次元'], ['青笋剧团', '话剧 戏剧'], ['图灵电脑协会', '计算机'],
]);

function terms(query) {
  return normalize(query).replace(/^(?:济南大学|济大)/, '')
    .replace(/^(?:想参加|想加入|想找|查找|搜索)/, '')
    .replace(/(?:中心|主|西)校区?/g, ' 中心校区 ')
    .replace(/(?:舜耕(?:校区)?|东校区?)/g, ' 舜耕校区 ')
    .replace(/(?:学生)?社团(?!联合会)|有哪些|哪里有/g, ' ')
    .split(/\s+/).map(term => term.replace(/(.{2,})(?:协会|社)$/, '$1')).filter(Boolean);
}

export function match(rows, { query = '', campus = '', group = '' } = {}) {
  const words = terms(query);
  return rows.flatMap(row => {
    const name = row.name.replace(/^济南大学/, '');
    const labels = [normalize(name).replace(/\s+/g, ''), aliases.get(name) || ''];
    // 同名跨校区/跨类别时，所有条件必须由同一条原始记录满足。
    const entries = row.entries.filter(entry => (!campus || campus === entry.campus) &&
      (!group || group === entry.group) && words.every(word =>
        labels.some(label => label.includes(word)) || entry.campus.includes(word) ||
        entry.group.includes(word) || (word === '科创' && entry.group === '科技创新类')));
    return entries.length ? [{ ...row, entries }] : [];
  });
}

// 另行收录的介绍不补写进原始名单，尤其不猜所属校区。
const introductions = [
  [/^(?:ftf|(?:ftf)?桌游(?:社)?|三国杀|兵棋|tcg)$/, 'FTF 桌游社 · 活动与联系方式', 'societies/ftf-board-game/'],
  [/^(?:研究生会|研会|校研会|校研究生会)$/, '研究生会 · 校团委介绍', 'organizations/#graduate'],
  [/^(?:纸艺社?|政法青协|阳光先锋青年志愿者协会)$/, '社团活动报道', 'societies/#reports'],
];

export function introduction(query) {
  const key = normalize(query).replace(/\s+/g, '').replace(/^(?:济南大学|济大)/, '');
  const hit = introductions.find(([pattern]) => pattern.test(key));
  if (hit) return { title: hit[1], url: new URL(hit[2], root).href };
}

export async function shortcuts(query) {
  const direct = introduction(query);
  if (direct) return [{ label: '生活', area: '生活', ...direct }];
  const rows = await directory();
  const hits = match(rows, { query });
  if (!hits.length) return [];
  const specific = hits.length === 1;
  const fragment = specific ? hits[0].id : 'find=' + encodeURIComponent(query.trim());
  const title = specific ? hits[0].name.replace(/^济南大学/, '') + ' · 查原汇总'
    : '在社团汇总中查看 ' + hits.length + ' 个名称';
  return [{ label: '社团', area: '生活', title, url: new URL('#' + fragment, root).href }];
}

// 即时导航的 pushState 不一定会更新浏览器的 :target，补充准确的行标记。
export function highlight() {
  const current = document.querySelector('.ujn-page[data-page-section=clubs]');
  current?.querySelector('li[id^=entry-][aria-current=location]')?.removeAttribute('aria-current');
  if (!current || !/^#entry-[a-f0-9]{12}$/.test(location.hash)) return;
  current.querySelector('li' + location.hash)?.setAttribute('aria-current', 'location');
}

for (const event of ['hashchange', 'ujn-fragment']) window.addEventListener(event, highlight);
