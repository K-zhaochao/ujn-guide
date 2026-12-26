/* 培养方案和转专业方案共用简称、方向与全角输入规则。 */
const aliases = new Map([
  ['计科', '计算机科学与技术'], ['网工', '网络工程'], ['网安', '网络空间安全'],
  ['ai', '人工智能'], ['信管', '信息管理与信息系统'], ['思政', '思想政治教育'],
  ['汉语言', '汉语言文学'], ['汉文', '汉语言文学'], ['数应', '数学与应用数学'],
  ['工管', '工商管理'], ['特教', '特殊教育'], ['应心', '应用心理学'],
  ['电气自动化', '电气工程及其自动化'], ['环工', '环境工程'], ['水利水电', '水利水电工程'],
  ['材科', '材料科学与工程'], ['视传', '视觉传达设计'], ['旅管', '旅游管理'],
]);
export const compact = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s()·]/g, '');
export function terms(query) {
  return query.normalize('NFKC').trim().split(/\s+/).flatMap(term => {
    const key = compact(term).replace(/专业$/, '');
    // 合并输入的“计科拔尖”“网工中外合作”也能区分同一代码的不同方向。
    const direction = key.match(/^(.+?)(非师范类?|师范类?|实验班|拔尖班?|创新班?|中外(?:合作(?:办学)?)?|专本贯通|3\+2)$/);
    if (direction && !direction[1].endsWith('非')) {
      const name = direction[1].replace(/专业$/, '');
      const track = direction[2].replace(/^(拔尖|创新)班$/, '$1');
      return [aliases.get(name) || name, track];
    }
    return aliases.get(key) || key;
  }).filter(Boolean);
}

export function includes(name, key) {
  // “生物制药（非师范类）”不应出现在师范筛选中。
  return name.includes(key) && !(key.startsWith('师范') && name.includes('非师范'));
}

export function inSchool(school, word) {
  const name = compact(school);
  // “政法学院”的末三字含“法学”。查法学时不应把同学院的行政管理也算进去。
  if ((word.endsWith('学院') && name.includes(word)) || name === word) return true;
  if (word === '文旅' || word === '文旅学院') return name === '文化和旅游学院';
  if (word === '信息学院') return name === '信息科学与工程学院';
  return name.replace(/学院$/, '').includes(word);
}

// 在专业查询页再次打开全站搜索时，主题仅切换片段，不一定重建正文。
// 用当前节点接收查询，避免持有已经离开的页面。
for (const type of ['hashchange', 'ujn-fragment']) {
  window.addEventListener(type, () => {
    if (!location.hash.startsWith('#find=')) return;
    document.querySelector('[data-program-search], [data-transfer-finder]')?.dispatchEvent(new Event('findmajor'));
  });
}

export function bindQuery(root, render, anchor = '') {
  const input = root.querySelector('input');
  function receive() {
    const query = new URLSearchParams(location.hash.slice(1)).get('find');
    if (!query) return false;
    history.replaceState(history.state, '', location.pathname + location.search + anchor);
    input.value = query.slice(0, input.maxLength);
    render();
    const title = root.closest('.ujn-page')?.querySelector(anchor || 'h1');
    title?.scrollIntoView({ block: 'start', behavior: 'instant' });
    return true;
  }
  root.addEventListener('findmajor', receive);
  return receive();
}
