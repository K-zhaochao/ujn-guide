import { normalize } from './runtime.js';

// 只补检索用的同义词。入口、说明、外链属性与分组均来自对应页面的原始 Markdown。
const aliases = {
  我的课表: '课程表 课程提醒 日程 日历 导入教务 排课 ics',
  自习助手: '空闲时间 空档 图书馆自习',
  成绩规划: '绩点 加权平均分 期末考多少 查分 成绩单 gpa',
  综测计算器: '综合测评 奖学金 综测分数 综合素质成绩',
  济大资料库: '济南大学资料库 济大资料cc 往年题 题库 真题 试题 期末复习 学习资料 复习资料 按课程名',
  报修与校园网: 'wifi 无线网 宿舍维修 故障 断网 上网 维修热线 故障说明',
  教务课表导入: 'LexSched 我的课表 课程表 正方 导入教务',
  十教楼层图: '门牌号 十教 教室 第10教学楼 找教室',
  智慧济大: '智慧校园 信息门户 统一身份认证',
  图书馆约座: '预约座位 抢座 选座 占座 图书馆预约 预约系统',
  教务处官网: '教务系统 教务在线 选课 考试',
  校园VPN: '校外访问 webvpn',
  校外访问数据库: '文献 carsi 图书馆 校外访问 知网',
  主校区开馆时间: '图书馆 开放时间 闭馆',
  校区地图: '校园地图 导航 教学楼 西校区 东校区',
  地点与实拍: '地点通 教室 宿舍 食堂 教学楼',
  校历与周次: '周数 教学周 考试周 开学 放假 寒假 暑假',
  上课时间表: '作息时间 课间 节次 下课',
  按索书号找阅览室: '图书馆找书 馆藏位置 书架',
  紧急联系: '保卫处 报警 急救',
  电话大全: '通讯录 联系方式 办公室',
  设施报修: '维修 宿舍报修',
  校园网排障: 'wifi 无线网 上网 登录 断网',
  各学院培养方案: '课程 专业 课程设置 学分',
  缓补考与重修: '挂科 补考 缓考',
  转专业: '换专业 跨专业',
  成绩与绩点: 'GPA 绩点换算 挂科 考试 成绩单',
  期末与绩点试算: 'GPA 期末考多少 成绩规划',
  荣誉评选与奖金: '奖学金 评优',
  科技创新奖励: '科创 竞赛',
  推免保送: '保研 研究生',
  学生证管理: '补办学生证',
  学生公寓管理办法: '宿舍 寝室',
  学生体质健康测试办法: '体测 体育 免测',
  学生违纪处分办法: '处分 违纪',
  学籍管理规定: '转专业 休学 退学',
  社团与组织: '学生会 招新 校园社团 兴趣爱好',
  老乡群: '同乡会 家乡',
  新生报到清单: '入学 迎新 开学',
  反馈与贡献: '纠错 提建议',
};

const compact = value => normalize(value).replace(/[\s·，、_-]+/g, '');

export function readCatalog(page, nav) {
  const tools = page.querySelector('.ujn-browse');
  const categories = [{ id: 'tools', title: '实用工具', blocks: [tools], scope: tools }];
  // 即时导航会把 #official 等片段改写为绝对地址，因此用 URL.hash 读取目标。
  for (const link of nav.querySelectorAll('a[href]')) {
    const id = link.hash.slice(1);
    const heading = document.getElementById(id);
    const list = heading?.nextElementSibling;
    if (!page.contains(heading) || !list?.matches('ul')) throw new Error('服务分组未匹配 ' + link.hash);
    const blocks = [heading, list];
    if (list.nextElementSibling?.matches('.ujn-online-note')) blocks.push(list.nextElementSibling);
    categories.push({ id, title: link.textContent.trim(), blocks, scope: list });
  }
  return catalogItems(categories);
}

function catalogItems(categories) {
  return categories.map(({ id, title, blocks, scope }) => ({
    id, title, blocks,
    items: [...scope.querySelectorAll('li a')].map(link => {
      const label = (link.querySelector('strong') || link).textContent.replace(/\s+/g, '');
      const extra = label.startsWith('校园卡') ? label.replace('校园卡', '一卡通') + ' 饭卡' : '';
      const keywords = [title, link.textContent, aliases[title] || '', aliases[label] || '', extra];
      const text = compact(keywords.join(' '));
      return { element: link.closest('li'), text, keywords,
        id: /\/teaching-10\/?$/.test(link.pathname) ? 'main-t10' : '' };
    }),
  }));
}

export function matchService(text, query) {
  return normalize(query).split(/\s+/).every(key => text.includes(compact(key)));
}

export function topicSource(page) {
  const section = page.dataset.pageSection;
  const campus = section === 'site-guide';
  const scopes = page.querySelectorAll(':scope > .ujn-topics > ul, :scope > .ujn-place-list:not([data-finder-browse])');
  const groups = [];
  for (const scope of scopes) {
    const heading = scope.previousElementSibling;
    if (!heading?.matches('h2[id]') || !scope.querySelector('li a')) continue;
    const title = heading.textContent.trim();
    groups.push({ id: heading.id, title, blocks: [heading, scope], scope });
  }
  if (!groups.length) return null;
  const first = groups[0].blocks[0];
  const before = campus ? page.querySelector(':scope > h1 ~ p')?.nextElementSibling || first : first;
  // 地图、校区介绍与原图默认保留。搜楼号时暂时让出位置，清空即恢复。
  const intro = [];
  if (campus) {
    for (let node = before; node && node !== first; node = node.nextElementSibling) {
      if (node.matches('p, details, hr, figure, .glightbox')) intro.push(node);
    }
  }
  const placeholder = campus ? '搜楼号、地点或设施' :
    section === 'rules' ? '搜规定，如体测、学籍' : '搜指南，如保研、补考';
  const noun = campus ? '地点' : section === 'rules' ? '规定' : '指南';
  return { before, groups: catalogItems(groups), intro, noun, placeholder };
}
