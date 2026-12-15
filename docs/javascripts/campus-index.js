/* 门牌号只作完整的数字匹配。例：一教 ≠ 十一教，学1 ≠ 学10。 */
const cache = new Map();
const base = new URL('../', import.meta.url);
const folders = { phone: 'phone-book/', place: 'site-guide/' };

function link(kind, path) {
  const root = new URL(folders[kind], base);
  const url = new URL(path, root);
  if (!url.href.startsWith(root.href)) throw new Error('导航地址无效');
  return url.href;
}

async function index(kind) {
  if (!cache.has(kind)) {
    const request = fetch(link(kind, 'finder.json')).then(async response => {
      if (!response.ok) throw new Error('索引暂时不可用');
      const records = await response.json();
      if (!Array.isArray(records) || !records.length) throw new Error('索引为空');
      return records;
    }).catch(error => {
      cache.delete(kind);
      throw error;
    });
    cache.set(kind, request);
  }
  return cache.get(kind);
}

const digits = '零一二三四五六七八九';
function number(text) {
  if (!text.includes('十')) return digits.indexOf(text);
  const [tens, units] = text.split('十');
  return (tens ? digits.indexOf(tens) : 1) * 10 + (units ? digits.indexOf(units) : 0);
}

function clean(text) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
    .replace(/([一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九])(?=教|食堂|学术报告厅|号楼)/g, number)
    .replace(/第(?=\d)/g, '').replace(/(教学楼|食堂)(\d+)/g, '$2$1')
    .replace(/(\d+)教(?:学楼)?/g, '$1教学楼')
    .replace(/宿舍楼?|学生公寓/g, '公寓')
    .replace(/(?:公寓|学)(\d+)(?:号楼)?|(\d+)号?(?:宿舍|公寓)/g, (_, a, b) => '公寓' + (a || b))
    .replace(/(\d+)/g, '#$1#');
}

function placeTerms(value) {
  return value.normalize('NFKC').replace(/中心校区/g, '主校区').replace(/舜耕(?!校区)/g, '舜耕校区')
    .replace(/(舜耕校区|主校区|北苑|南苑)/g, ' $1 ')
    .replace(/(\d|第|学|公寓|宿舍)\s+(?=\d|教|食堂|号楼)/g, '$1')
    .split(/\s+/).filter(Boolean).map(clean);
}

export function findPlaces(pages, value) {
  const words = placeTerms(value);
  if (!words.length) return [];
  const hits = [];
  for (const page of pages) {
    const { campus, name, note, url, sections } = page;
    const title = clean(name);
    const matches = text => words.every(word => campus.includes(word) || text.includes(word));
    const titleMatch = matches(title);
    // 广义类别只展示一次，具体门牌、校门和设施则直接跳到小节。
    const parts = titleMatch && !name.includes('·') ? [] : sections.filter(([label]) => {
      if (words.some(word => /^公寓(?:#\d+#)?$/.test(word)) && !title.includes('公寓')) return false;
      return matches(clean(label)) && (!titleMatch || words.some(word => clean(label) === word));
    });
    if (parts.length) {
      for (const [label, id] of parts) {
        hits.push({ campus, title: label, detail: name, url: link('place', url + '#' + id), rank: 0 });
      }
    } else if (titleMatch || matches(clean(name + ' ' + note))) {
      hits.push({ campus, title: name, detail: note, url: link('place', url), rank: titleMatch ? 0 : 1 });
    }
  }
  return hits.sort((a, b) => a.rank - b.rank);
}

export function findPhones(groups, value) {
  const { normalize, terms } = window.UJNDirectory;
  const words = terms(value);
  if (!words.length) return [];
  const hits = [];
  for (const group of groups) {
    const name = normalize(group.name);
    for (const [title, lines] of group.rows) {
      const office = normalize(title);
      const text = [name, office, ...lines.map(normalize)].join('|');
      if (!words.every(word => text.includes(word))) continue;
      // 按事务搜索时，业务窗口优先于兼任该职的负责人。
      const rank = words.includes(office) ? 0 : /书记|长室|主任室|副处长/.test(title) ? 2 : 1;
      hits.push({ title, lines, detail: group.name, url: link('phone', group.url), rank });
    }
  }
  return hits.sort((a, b) => a.rank - b.rank);
}

export async function lookup(kind, value) {
  const data = await index(kind);
  return kind === 'phone' ? findPhones(data, value) : findPlaces(data, value);
}

// 精确匹配漫游用语，不抢占普通校名、楼号和舜耕校区查询。
const tourNames = new Set([
  '3d', '3d视角', '3d视角走济大', '3d走济大', '走济大', '济大3d', '3d济大', '3d主校区',
  '3d校园', '3d地图', '3d校园地图', '3d漫游', '3d校园漫游', '校园漫游', '主校区漫游',
  '济大漫游', '云游济大', '云逛济大', '三维校园', '数字校园', '虚拟校园',
]);
export function isCampusTour(query) {
  return tourNames.has(query.normalize('NFKC').toLowerCase().replace(/\s+/g, ''));
}

// 全站搜索只补充少量明确的入口，不取代 Pagefind 的全文结果。
const destinations = new Map([
  ['转专业', ['转专业须知', 'green-book/major-transfer/guide/']],
  ['奖学金', ['荣誉评选与奖金', 'green-book/scholarship/honor-award/']],
  ['综测', ['综测计算器', 'green-book/scholarship/zongce-calculator/']],
  ['电话', ['电话大全', 'phone-book/']],
  ['找电话', ['电话大全', 'phone-book/']],
  ['找地点', ['地点通', 'site-guide/']],
  ['新生', ['新生指南', 'campus-life/getting-started/']],
  ['校历', ['学期周次与考试周', 'school-calendar/', '校历']],
  ['考试周', ['集中考试周', 'school-calendar/']],
  ['第几周', ['查看教学周', 'school-calendar/']],
]);

export async function shortcuts(query) {
  if (query.length < 2 || query.length > 32) return [];
  if (isCampusTour(query)) {
    return [{ label: '主校区', title: '3D 视角走济大', url: 'https://3d.济大资料.cc/', external: true }];
  }
  const target = destinations.get(query);
  if (target) return [{ label: '直达', title: target[0], url: new URL(target[1], base).href, exact: target[2] }];

  const term = query.replace(/联系电话|电话号码|电话|联系方式/g, '').trim();
  const phoneIntent = term !== query || /处|办公室|招生|图书馆|医院|保卫|学工|后勤|学院|教务|校园卡|科$|^\d{5,}$/.test(term);
  const [places, phones] = await Promise.all([
    term === query ? lookup('place', query).catch(() => []) : [],
    phoneIntent && term ? lookup('phone', term).catch(() => []) : [],
  ]);
  const links = places.length > 2 ? [] : places.map(hit => {
    // 仅在查询本身是门牌号时收窄全文检索。「文学院」也能命中三教，
    // 但同名学院的电话和培养方案仍然有用。
    const numbered = hit.title.match(/^第\s*\d+\s*(?:教学楼|食堂|学术报告厅)/);
    const byNumber = numbered && placeTerms(query).includes(clean(numbered[0]));
    const dorm = hit.title.startsWith('学') ? hit.title.match(/学\d+/g) : null;
    const exact = byNumber ? numbered[0] : dorm?.find(label => placeTerms(query).includes(clean(label)));
    return { label: hit.campus, title: hit.title, url: hit.url, exact };
  });
  if (phones.length && phones.every(hit => hit.url === phones[0].url)) {
    const first = phones[0];
    const group = first.detail.split(/[ 、（]/)[0];
    links.push({
      label: '电话', title: phones.length === 1 && first.title.length < 15 ? first.title : group,
      url: first.url, exact: query !== term && !query.includes('"') ? query : undefined,
    });
  }
  return links;
}
