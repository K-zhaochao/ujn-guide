/* 门牌号只作完整的数字匹配。例：一教 ≠ 十一教，学1 ≠ 学10。 */
import { building, roomQuery, positionOf } from './room-index.js?v=20261226-1';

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
    .replace(/^j0?(\d{1,2})$/, '$1教')
    .replace(/([一二三四五六七八九]|\d+)餐(?:厅)?$/g, '$1食堂')
    .replace(/寝室|宿舍楼/g, '宿舍')
    .replace(/(?:学|宿舍|公寓)([一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九])(?:号楼)?$/g,
      (_, numeral) => '公寓' + number(numeral))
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

function photo(page, section = '') {
  const id = page.photos?.[section];
  if (typeof id === 'string' && /^[0-9a-f]{32}$/.test(id)) {
    return new URL('assets/place-thumbs/' + id + '.webp', base).href;
  }
}

// 地图和地点检索共享别名、门牌边界与同一份构建索引。
export async function mapPoints() {
  const pages = await index('place');
  return pages.flatMap(page => (page.points || []).map(point => {
    const label = page.sections.find(([, id]) => id === point.section)?.[0] || '';
    return {
      ...point, campus: page.campus, photo: photo(page, point.section),
      detail: link('place', page.url + (point.section ? '#' + point.section : '')),
      keywords: [point.name, point.group, page.name.includes('其他') ? '' : page.name,
        point.group === '公寓' ? '' : label, page.campus, point.section ? '' : page.note],
    };
  }));
}

export function filterPoints(points, query) {
  if (roomQuery(query)) return points.filter(point => point.id === 'main-t10');
  const terms = placeTerms(query);
  return points.filter(point => {
    const labels = point.keywords.map(clean);
    return terms.every(term => labels.some(label => label.includes(term)));
  });
}

// 课表只链接到唯一匹配的公开建筑。教室号和自由填写的文字留在当前页面。
export function venue(points, value) {
  const text = value.normalize('NFKC').trim().replace(/^中心校区/, '主校区')
    .replace(/^舜耕(?!校区)/, '舜耕校区');
  const campus = text.match(/^(主校区|舜耕校区)/)?.[0];
  const building = text.slice(campus?.length || 0).trim()
    .replace(/(?:[\s·#-]+|(?<=[教楼馆]))[A-Za-z]?\d{2,5}(?:室|教室)?$/i, '');
  const name = clean(building);
  if (!name) return null;
  const matches = points.filter(p => (!campus || p.campus === campus) && clean(p.name) === name);
  if (matches.length !== 1) return null;
  const point = matches[0];
  return { label: point.campus + ' · ' + point.name, url: link('place', 'map/#' + point.id) };
}

function mapUrl(page, words, section) {
  let candidates = (page.points || []).filter(point => point.section === section);
  if (candidates.length > 1) candidates = candidates.filter(p => words.some(word => clean(p.name) === word));
  if (candidates.length !== 1) return undefined;
  return link('place', 'map/#' + candidates[0].id);
}

export function findPlaces(pages, value) {
  const target = roomQuery(value);
  if (target) {
    const page = pages.find(p => p.url === building);
    if (!page) return [];
    return [{ campus: page.campus, title: page.name + ' · ' + target.title,
      detail: target.room ? target.floor + ' 楼 · ' + positionOf(target) : '查看门牌和楼梯位置',
      url: link('place', page.url + '#' + target.fragment), map: mapUrl(page, []), photo: photo(page), rank: 0 }];
  }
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
        hits.push({ campus, title: label, detail: name, url: link('place', url + '#' + id),
          map: mapUrl(page, words, id), photo: photo(page, id), rank: 0 });
      }
    } else if (titleMatch || matches(clean(name + ' ' + note))) {
      hits.push({ campus, title: name, detail: note, url: link('place', url),
        map: mapUrl(page, words), photo: photo(page), rank: titleMatch ? 0 : 1 });
    }
  }
  return hits.sort((a, b) => a.rank - b.rank);
}

const phoneIndexes = new WeakMap();

function contact(group, title, lines, anchor) {
  const url = link('phone', group.url);
  const rowUrl = anchor && /^office-[0-9a-f]{12}$/.test(anchor) ? new URL('#' + anchor, url).href : url;
  return { title, lines, detail: group.name, url, rowUrl };
}

export function findPhones(groups, value) {
  const { normalize, terms, phoneIndex, matchPhone, orderedLines } = window.UJNDirectory;
  const words = terms(value);
  if (!words.length) return [];
  const hits = [];
  for (const group of groups) {
    for (const row of group.rows) {
      const [title, lines, anchor] = row;
      if (!phoneIndexes.has(row)) phoneIndexes.set(row, phoneIndex(group.name, title, lines));
      if (!matchPhone(phoneIndexes.get(row), words)) continue;
      // 按事务搜索时，业务窗口优先于兼任该职的负责人。
      const rank = words.includes(normalize(title)) || /热线$|急诊电话$|报警电话$/.test(title)
        ? 0 : /书记|长室|主任室|副处长/.test(title) ? 2 : 1;
      hits.push({ ...contact(group, title, orderedLines(lines, words), anchor), rank });
    }
  }
  return hits.sort((a, b) => a.rank - b.rank);
}

// 仅电话首页使用。沿用搜索索引和真实的部门锚点，号码更新时不必再改快捷入口。
export async function phoneRows() {
  const groups = await index('phone');
  return groups.flatMap(group => group.rows.map(row => contact(group, ...row)));
}

// 空查询只在用户明确选择校区或类别后展开。沿用已校验的地图点和电话原表。
export async function browseLocations() {
  const points = await mapPoints();
  return points.map(point => ({
    title: point.name, photo: point.photo, detail: point.group, campus: point.campus,
    url: point.detail, map: link('place', 'map/#' + point.id),
  }));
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
  ...['社团', '找社团', '查社团', '社团招新', '学生社团', '社团汇总', '社团与组织', '有哪些社团'].map(word =>
    [word, ['按兴趣和校区找社团', 'clubs/']]),
  ...['可以加几个社团', '能加几个社团', '可以加入几个社团', '社团上限', '社团数量限制', '社团怎么退', '退社团'].map(word =>
    [word, ['学生社团的加入上限与退出规定', 'rules/other/student-organizations/#members']]),
  ...['社费', '社团会费', '社团收费', '社团经费', '社团赞助'].map(word =>
    [word, ['社团会费与校外资助规定', 'rules/other/student-organizations/#fees']]),
  ['校级组织', ['校团委介绍的六个学生组织', 'clubs/organizations/']],
  ['社团活动', ['学校发布的社团活动报道', 'clubs/societies/#reports']],
  ['课表', ['我的课表与日程', 'tools/timetable/']],
  ['我的课表', ['我的课表与日程', 'tools/timetable/']],
  ['日程', ['我的课表与日程', 'tools/timetable/']],
  ['离线', ['离线包与添加到主屏幕', 'tools/offline/']],
  ['离线包', ['下载校园通离线包', 'tools/offline/']],
  ['添加到主屏幕', ['把校园通添加到主屏幕', 'tools/offline/']],
  ['安装校园通', ['把校园通添加到主屏幕', 'tools/offline/']],
  ['地图', ['主校区和舜耕校区地图', 'site-guide/map/']],
  ['校区地图', ['主校区和舜耕校区地图', 'site-guide/map/']],
  ['校园地图', ['主校区和舜耕校区地图', 'site-guide/map/']],
  ['主校区地图', ['主校区地图', 'site-guide/map/#main']],
  ['舜耕校区地图', ['舜耕校区地图', 'site-guide/map/#shungeng']],
  ['补考', ['缓补考与重修须知', 'green-book/academic/retake/']],
  ['挂科', ['缓补考与重修须知', 'green-book/academic/retake/']],
  ['重修', ['缓补考与重修须知', 'green-book/academic/retake/']],
  ['绩点', ['成绩与绩点规则', 'green-book/academic/score-rules/']],
  ['成绩规划', ['期末分数、成绩单与目标 GPA 试算', 'tools/targets/']],
  ...['成绩单', '成绩单导入', '按学分算绩点', '加权绩点', '绩点计算', '绩点试算', '绩点计算器', '平均学分绩点', '平均绩点',
    '算绩点', '算gpa', '成绩单gpa', 'gpa计算', 'gpa计算器', '加权gpa', '学期gpa'].map(word =>
    [word, ['从成绩单算 GPA', 'tools/targets/#grade-sheet']]),
  ['期末', ['期末要考多少分', 'tools/targets/']],
  ['期末成绩', ['期末要考多少分', 'tools/targets/']],
  ['期末要考多少分', ['期末要考多少分', 'tools/targets/']],
  ['总评', ['期末要考多少分', 'tools/targets/']],
  ['绩点规划', ['目标 GPA 试算', 'tools/targets/#gpa']],
  ['目标绩点', ['目标 GPA 试算', 'tools/targets/#gpa']],
  ['gpa', ['目标 GPA 试算', 'tools/targets/#gpa']],
  ['目标gpa', ['目标 GPA 试算', 'tools/targets/#gpa']],
  ['培养方案', ['各学院培养方案', 'green-book/academic/curriculum/']],
  ['核心课程', ['按核心课程查专业', 'green-book/academic/curriculum/']],
  ['专业代码', ['查专业代码与培养方案', 'green-book/academic/curriculum/']],
  ['毕业学分', ['按专业查培养方案和学分', 'green-book/academic/curriculum/']],
  ['校园卡', ['校园卡使用指南', 'site-guide/main-campus/campus-card-guide/']],
  ['校园卡挂失', ['校园卡挂失与补办', 'site-guide/main-campus/campus-card-guide/#q1']],
  ['校园卡丢了', ['挂失电话与补办流程', 'site-guide/main-campus/campus-card-guide/#q1']],
  ['一卡通挂失', ['挂失电话与补办流程', 'site-guide/main-campus/campus-card-guide/#q1']],
  ['校园卡补办', ['校园卡补办流程和地点', 'site-guide/main-campus/campus-card-guide/#replace']],
  ['补卡', ['校园卡补办流程和地点', 'site-guide/main-campus/campus-card-guide/#replace']],
  ['校园卡余额', ['查余额和消费流水', 'site-guide/main-campus/campus-card-guide/#account']],
  ['校园卡密码', ['校园卡密码与消费上限', 'site-guide/main-campus/campus-card-guide/#account']],
  ['校园卡充值', ['校园卡充值', 'site-guide/main-campus/campus-card-guide/#q2']],
  ['圈存', ['校园卡充值与圈存机位置', 'site-guide/main-campus/campus-card-guide/#q2']],
  ['查资料', ['济大资料库', 'tools/library/']],
  ['历年真题', ['济大资料库', 'tools/library/']],
  ['转专业', ['转专业指南与历年方案', 'green-book/major-transfer/guide/']],
  ['转专业条件', ['转专业申请条件', 'green-book/major-transfer/guide/#requirements']],
  ['转专业要求', ['转专业申请条件', 'green-book/major-transfer/guide/#requirements']],
  ['转专业申请', ['转专业办理流程', 'green-book/major-transfer/guide/#apply']],
  ['转专业流程', ['转专业办理流程', 'green-book/major-transfer/guide/#apply']],
  ['转专业方案', ['按专业查学院方案和往年计划', 'green-book/major-transfer/guide/#plans']],
  ['转专业名额', ['查转专业历年拟接收计划', 'green-book/major-transfer/guide/#plans']],
  ['奖学金', ['荣誉评选与奖金', 'green-book/scholarship/honor-award/']],
  ['综测', ['综测计算器', 'green-book/scholarship/zongce-calculator/']],
  ['电话', ['电话大全', 'phone-book/']],
  ['找电话', ['电话大全', 'phone-book/']],
  ['通讯录', ['电话大全', 'phone-book/']],
  ['找地点', ['地点通', 'site-guide/']],
  ['新生', ['新生指南', 'campus-life/getting-started/']],
  ['新生报到', ['到校地址和开学清单', 'campus-life/getting-started/']],
  ['开学清单', ['新生指南', 'campus-life/getting-started/']],
  ['换设备', ['备份与恢复', 'tools/backup/']],
  ['备份', ['备份与恢复', 'tools/backup/']],
  ['恢复备份', ['恢复本机记录', 'tools/backup/#restore']],
  ['备份与恢复', ['备份与恢复', 'tools/backup/']],
  ['主校区地址', ['主校区地址与地图', 'campus-life/getting-started/#arrival-main']],
  ['中心校区地址', ['主校区地址与地图', 'campus-life/getting-started/#arrival-main']],
  ['舜耕校区地址', ['舜耕校区地址与地图', 'campus-life/getting-started/#arrival-shungeng']],
  ['学校地址', ['校区地址与报到清单', 'campus-life/getting-started/']],
  ['入校路线', ['入校路线攻略', 'campus-life/getting-started/#route']],
  ['到校路线', ['入校路线攻略', 'campus-life/getting-started/#route']],
  ['校历', ['学期周次与考试周', 'school-calendar/', '校历']],
  ['作息', ['上课时间表', 'school-calendar/#periods']],
  ['作息时间', ['上课时间表', 'school-calendar/#periods']],
  ['作息时间表', ['上课时间表', 'school-calendar/#periods']],
  ['上课时间', ['上课时间表', 'school-calendar/#periods']],
  ['上课时间表', ['上课时间表', 'school-calendar/#periods']],
  ['节次', ['上课时间表', 'school-calendar/#periods']],
  ['几节课', ['上课时间表', 'school-calendar/#periods']],
  ['学校线上服务', ['学校线上服务', 'tools/#official']],
  ['考试周', ['集中考试周', 'school-calendar/']],
  ['第几周', ['查看教学周', 'school-calendar/']],
]);

// 只认固定的学校网址与精确别名。输入搜索词时不向这些站点发送请求。
const official = [
  ['智慧济大', 'https://portal.ujn.edu.cn/', '生活', ['智慧济南大学', '智慧济大门户', '学校门户', '统一身份认证']],
  ['图书馆约座', 'https://seat.ujn.edu.cn/', '学业', ['座位预约', '预约座位', '图书馆座位预约', '图书馆预约', '约座', '选座', '预约自习室', 'seat']],
  ['教务处官网', 'https://jwc.ujn.edu.cn/', '学业', ['教务处网站']],
  ['学生办事指南', 'https://jwc.ujn.edu.cn/fwzq/xsfw/bszn.htm', '学业', ['教务处办事指南', '教务办事指南']],
  ['图书馆官网', 'https://library.ujn.edu.cn/', '学业', ['图书馆网站', '济南大学图书馆官网']],
  ['主校区开馆时间', 'https://library.ujn.edu.cn/rgzn/kfsj.htm', '学业', ['主校区图书馆时间', '主校区图书馆开放时间', '主校图书馆时间', '主校区图书馆几点开门']],
  ['校外访问数据库', 'https://library.ujn.edu.cn/sjkdh/CARSIzy.htm', '学业', ['校外访问', '校外访问知网', 'carsi']],
  ['校园 VPN', 'https://cio.ujn.edu.cn/vpn.htm', '生活', ['济大vpn', '学校vpn', 'vpn']],
  ['学校官网', 'https://www.ujn.edu.cn/', '生活', ['济大官网', '济南大学官网', '学校网站']],
  ['本科招生网', 'https://admission.ujn.edu.cn/', '学业', ['本科招生', '招生网', '济大招生网']],
  ['企业微信激活', 'https://cio.ujn.edu.cn/index/zhjdAPP/qywxjh.htm', '生活', ['智慧济大激活', '企业微信', '激活企业微信', '智慧济大微校园']],
  ['一网通办指南', 'https://cio.ujn.edu.cn/info/1109/1861.htm', '生活', ['一网通办', '办事大厅', '一网通办登录']],
];

// 后勤网站把在线维修称为“网络报修”，同学也会用它来描述上网故障。
const help = [
  ['repair', '设施报修与后勤维修热线', ['报修', '报修与校园网', '后勤', '宿舍报修', '寝室报修', '教室报修', '水电报修', '后勤报修',
    '设施报修', '报修电话', '后勤维修', '维修热线', '漏水', '水管漏水', '宿舍漏水', '停电', '宿舍停电', '网络报修', '报修上网']],
  ['network', '校园网连接、排障与运维电话', ['校园网', '校园网报修', '网络报修', '校园网故障', '上网', '断网', '宿舍断网', '宿舍宽带',
    '校园网怎么连', '校园网怎么登录', '校园网密码', '校园网连不上', '连不上网', '上不了网', '无线网', '校园无线网', 'wifi', 'wi-fi', 'ujn-campus', 'ujn校网']],
  ['remote', '校外访问数据库与 WebVPN', ['webvpn', '校外上网', '校外访问指南', '校外怎么上知网', '校外用知网', '校外查论文', '校外访问校园网']],
];

export async function shortcuts(query) {
  if (query.length < 2 || query.length > 32) return [];
  if (isCampusTour(query)) {
    return [{ label: '主校区', title: '3D 视角走济大', url: 'https://3d.济大资料.cc/', external: true }];
  }
  const key = query.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const study = key.match(/^(主校区?|西校区?|舜耕(?:校区)?|东校区?)?(?:图书馆)?(?:自习|约自习|自习助手|找自习时间|自习空档|空闲时间|课间空档|哪天没课|什么时候没课|空闲时段)$/);
  if (study) {
    const code = !study[1] ? '' : /^(?:舜耕|东校)/.test(study[1]) ? '#shungeng' : '#main';
    const title = code ? (code === '#main' ? '主校区' : '舜耕校区') + '图书馆自习助手' : '自习助手';
    return [{ label: '课表', title, url: new URL('tools/study/' + code, base).href, area: '学业' }];
  }
  const support = help.filter(([, , names]) => names.includes(key.replace(/^(?:主校区|舜耕(?:校区)?)/, '')));
  if (support.length) return support.map(([anchor, title]) => ({
    label: '生活', area: '生活', title, url: new URL('tools/support/#' + anchor, base).href,
  }));
  if (/^(?:主校区|舜耕(?:校区)?|南院|南苑)?(?:校内|校医院|校园)?(?:急诊|急救|紧急求助|紧急联系|110(?:报警)?|报警)(?:电话)?$/.test(key)) {
    return [{ label: '电话', title: '校园报警与校医院急诊', url: new URL('phone-book/#urgent', base).href }];
  }
  const target = destinations.get(key.replace(/^(?:济大|济南大学|怎么|如何|申请)转专业$/, '转专业'));
  if (target) return [{ label: '直达', title: target[0], url: new URL(target[1], base).href, exact: target[2] }];
  if (/社团|(?:协会|剧团|文学社|剧社|学生会|研会|社联|漫画社|动漫社|外语社|纸艺社|青协|青志联|校会|桌游社|羽毛球社?|篮球社?|跑团|足球社?|吉他社?|滑板|轮滑|二次元|摄影|网球社?|话剧|象棋|围棋|乒乓球社?|舞社|桌游|ftf|三国杀|兵棋|tcg|学生组织|志愿服务|志愿者|青年通讯社|国旗护卫队|广播台|挑战杯)$/.test(key)) {
    try {
      const clubs = await import('./clubs.js?v=20261226-8');
      const hits = await clubs.shortcuts(query);
      if (hits.length) return hits;
    } catch { /* 原始名单和活动报道仍可通过全文搜索访问。 */ }
  }
  // 不截获 J10 等教学楼简称，也不把没有明确指向书籍的课程名当馆藏。
  if (!/^(?:j\d|舜耕|东校)/.test(key) &&
      /图书馆|找书|馆藏|索书号|分类号|阅览室|的?书(?:在|哪|怎么|$)|^(?:t[a-z]|i\d|[a-z]\d{2})/.test(key)) {
    try {
      const shelves = await import('./shelves.js?v=20261229-1');
      const matches = await shelves.roomShortcuts(key);
      if (matches.length) return matches;
    } catch { /* 离线索引尚未下载时仍可继续搜索正文。 */ }
  }
  const transfer = key.match(/^([\p{Script=Han}a-z]{2,18})转专业(?:名额|方案|条件|要求)?$/u) ||
    query.normalize('NFKC').trim().match(/^转专业\s+([\p{Script=Han}a-zA-Z]{2,18})$/u);
  if (transfer && !['如何', '怎么', '可以', '能否', '申请', '关于', '济大', '济南大学'].includes(transfer[1])) {
    const url = new URL('green-book/major-transfer/guide/', base);
    url.hash = 'find=' + encodeURIComponent(transfer[1]);
    return [{ label: '转专业', title: '查“' + transfer[1] + '”学院方案与历年计划', url: url.href }];
  }
  if (/培养方案|核心课程|毕业学分|专业代码/.test(key)) {
    try {
      const mod = await import('./curriculum.js?v=20261229-1');
      const programs = await mod.programShortcuts(query);
      if (programs.length) return programs;
    } catch { /* 原件目录和正文仍可通过全文检索访问。 */ }
  }

  const service = official.find(([name, , , aliases]) =>
    key === name.toLowerCase().replace(/\s+/g, '') || aliases.includes(key));
  if (service) {
    const [title, url, area] = service;
    return [{ label: '校方网站', title, url, area, external: true }];
  }

  const term = query.replace(/联系电话|电话号码|电话|联系方式/g, '').trim();
  const phoneNumber = /^(?:校内(?:短号)?|短号|尾号)?(?:\d{4,5}|\d{8}|0531[-—]?\d{8})$/.test(key);
  const phoneIntent = phoneNumber || term !== query || /处|办公室|招生|图书馆|医院|保卫|学工|后勤|学院|教务|校园卡|科$/.test(term);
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
  if (phoneNumber && phones.length) {
    for (const hit of phones.slice(0, 3)) {
      const office = hit.detail.split(/[ 、（]/)[0] + ' · ' + hit.title;
      links.push({ label: '电话', title: office + '　' + hit.lines[0], url: hit.rowUrl });
    }
  } else if (phones.length && phones.every(hit => hit.url === phones[0].url)) {
    const first = phones[0];
    const group = first.detail.split(/[ 、（]/)[0];
    links.push({
      label: '电话', title: phones.length === 1 && first.title.length < 15 ? first.title : group,
      url: phones.length === 1 ? first.rowUrl : first.url, exact: query !== term && !query.includes('"') ? query : undefined,
    });
  }
  return links;
}
