import { normalize } from './runtime.js';

// 只补检索用的同义词。入口、说明、外链属性与分组均来自 tools/index.md。
const aliases = {
  我的课表: '课程表 课程提醒 日程 日历 导入教务 排课 ics',
  自习助手: '空闲时间 空档 图书馆自习',
  成绩规划: '绩点 加权平均分 期末考多少 查分 成绩单 gpa',
  综测计算器: '综合测评 奖学金 综测分数',
  济大资料库: '济南大学资料库 济大资料cc 往年题 题库 真题 试题 期末复习 学习资料',
  报修与校园网: 'wifi 无线网 宿舍维修 故障 断网 上网',
  备份与恢复: '换手机 换电脑 迁移 同步 导入 导出',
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
  return categories.map(({ id, title, blocks, scope }) => ({
    id, title, blocks,
    items: [...scope.querySelectorAll('li a')].map(link => {
      const label = (link.querySelector('strong') || link).textContent.replace(/\s+/g, '');
      const extra = label.startsWith('校园卡') ? label.replace('校园卡', '一卡通') + ' 饭卡' : '';
      const text = compact([title, link.textContent, aliases[label] || '', extra].join(' '));
      return { element: link.closest('li'), text };
    }),
  }));
}

export function matchService(text, query) {
  return normalize(query).split(/\s+/).every(key => text.includes(compact(key)));
}
