/* 首页只保存服务标识，目标网址和图标始终从站内的固定目录读取。 */
import { records, element } from './personal.js?v=20261226-1';

export const entries = new Map([
  ['library', ['查资料', 'tools/library/', '济大资料库']],
  ['calculator', ['算综测', 'green-book/scholarship/zongce-calculator/', '综合测评成绩计算器']],
  ['phone', ['找电话', 'phone-book/', '校园通讯录']],
  ['places', ['找地点', 'site-guide/', '校园导览']],
  ['calendar', ['看校历', 'school-calendar/']],
  ['card', ['校园卡', 'site-guide/main-campus/campus-card-guide/']],
  ['plan', ['我的课表', 'tools/timetable/']],
  ['map', ['校区地图', 'site-guide/map/']],
  ['targets', ['成绩规划', 'tools/targets/', '试算期末成绩和目标绩点']],
  ['seat', ['预约座位', 'https://seat.ujn.edu.cn/', '图书馆预约系统']],
  ['study', ['自习助手', 'tools/study/', '比对课表，安排图书馆自习']],
  ['portal', ['智慧济大', 'https://portal.ujn.edu.cn/']],
  ['time', ['上课时间', 'school-calendar/#periods']],
  ['arrival', ['新生清单', 'campus-life/getting-started/']],
  ['express', ['主校快递', 'site-guide/main-campus/express/', '主校区快递站']],
  ['shungeng', ['舜耕快递', 'site-guide/shungeng-campus/express/']],
  ['support', ['报修上网', 'tools/support/', '维修热线、校园无线网与校外访问']],
  ['major', ['转专业', 'green-book/major-transfer/guide/']],
  ['curriculum', ['培养方案', 'green-book/academic/curriculum/', '按专业和课程查找培养方案']],
  ['award', ['奖学金', 'green-book/scholarship/honor-award/']],
  ['guide', ['绿皮书', 'green-book/']],
  ['affairs', ['学生办事', 'https://jwc.ujn.edu.cn/fwzq/xsfw/bszn.htm', '教务处办事指南']],
  ['clubs', ['社团组织', 'clubs/']],
  ['pets', ['宠物图鉴', 'pets/', '宠物收集录']],
  ['rules', ['规章制度', 'rules/']],
  ['offline', ['离线使用', 'tools/offline/']],
]);
export const defaults = [...entries.keys()].slice(0, 7);
export const choices = records('quick-v1', id => entries.has(id));
const base = new URL('../', import.meta.url);
const sprite = new URL('assets/images/shortcuts.svg', base);
const ns = 'http://www.w3.org/2000/svg';
const xlink = 'http://www.w3.org/1999/xlink';

export function selection() {
  return [...new Set([...choices.read(), ...defaults])].slice(0, defaults.length);
}

export function service(id) {
  if (id === 'all') return { name: '全部服务', label: '全部服务，固定', url: new URL('tools/', base) };
  const [name, path, detail] = entries.get(id);
  const external = path.startsWith('https://');
  const label = [name, detail, external && '在新标签页打开'].filter(Boolean).join('，');
  return { name, label, url: new URL(path, base), external };
}

function paint(node, id) {
  const { name, label, url, external } = service(id);
  const image = document.createElementNS(ns, 'svg');
  image.setAttribute('viewBox', '0 0 64 64');
  image.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttributeNS(xlink, 'xlink:href', sprite.href + '#' + id);
  image.append(use);
  node.replaceChildren(image, document.createTextNode(name));
  node.dataset.quick = id;
  node.setAttribute('aria-label', label);
  if (external) {
    const badge = element('span', 'quick-external', '↗');
    badge.setAttribute('aria-hidden', 'true');
    node.append(badge);
  }
  if (node.tagName !== 'A') return;
  node.href = url;
  if (external) {
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
  } else {
    node.removeAttribute('target');
    node.removeAttribute('rel');
  }
}

function refreshHome() {
  const links = document.querySelectorAll('.ujn-home-quick:not([data-campus-component]) a:not([data-quick="all"])');
  if (!links.length) return;
  const ids = selection();
  links.forEach((link, i) => {
    if (ids[i] && link.dataset.quick !== ids[i]) paint(link, ids[i]);
  });
}

window.addEventListener('storage', event => {
  if (!event.key || event.key === choices.name) refreshHome();
});

export function editor(page) {
  const dialog = element('dialog', 'ujn-dialog quick-editor');
  dialog.setAttribute('aria-labelledby', 'quick-title');
  dialog.setAttribute('aria-describedby', 'quick-guide');
  dialog.dataset.pagefindIgnore = '';
  dialog.innerHTML = `
    <header>
      <h2 id="quick-title">设置首页入口</h2>
      <button type="button" class="ujn-icon-button" data-close aria-label="关闭设置">
        <svg class="ujn-icon" aria-hidden="true"><use xlink:href="#ujn-i-close"/></svg>
      </button>
    </header>
    <div class="quick-content">
      <p id="quick-guide">点选一格，再移动或替换。仅本机生效。</p>
      <div class="quick-grid quick-preview" role="group" aria-label="首页当前顺序"></div>
      <div class="quick-order">
        <strong role="status" aria-atomic="true"></strong>
        <button type="button" data-before aria-label="前移一格"><span aria-hidden="true">← </span>前移</button>
        <button type="button" data-after aria-label="后移一格">后移<span aria-hidden="true"> →</span></button>
      </div>
      <h3>替换成</h3>
      <div class="quick-grid quick-library" role="group" aria-label="可替换的服务"></div>
    </div>
    <div class="quick-actions">
      <button type="button" data-defaults>恢复默认</button>
      <button type="button" data-close>取消</button>
      <button type="button" data-apply>保存</button>
    </div>`;
  const get = selector => dialog.querySelector(selector);
  const initial = selection();
  let draft = [...initial];
  let position = 0;
  const slots = [...draft, 'all'].map((id, index) => {
    const button = element('button');
    button.type = 'button';
    paint(button, id);
    button.disabled = id === 'all';
    if (!button.disabled) button.addEventListener('click', () => { position = index; select(); });
    get('.quick-preview').append(button);
    return button;
  });
  function select() {
    slots.forEach((button, i) => {
      if (button.disabled) return;
      button.setAttribute('aria-pressed', String(i === position));
      if (button.dataset.quick !== draft[i]) paint(button, draft[i]);
    });
    get('[role=status]').textContent = '第 ' + (position + 1) + ' 格 · ' + service(draft[position]).name;
    get('[data-before]').disabled = !position;
    get('[data-after]').disabled = position === draft.length - 1;
  }
  function alternatives() {
    const available = [...entries.keys()].filter(id => !draft.includes(id));
    get('.quick-library').replaceChildren(...available.map(id => {
      const button = element('button');
      button.type = 'button';
      paint(button, id);
      button.addEventListener('click', () => {
        draft[position] = id;
        select();
        alternatives();
        slots[position].focus();
        get('.quick-content').scrollTop = 0;
      });
      return button;
    }));
  }
  function move(step) {
    const to = position + step;
    if (!draft[to]) return;
    [draft[position], draft[to]] = [draft[to], draft[position]];
    position = to;
    select();
    if (document.activeElement?.disabled || document.activeElement === document.body) slots[position].focus();
  }
  get('[data-before]').addEventListener('click', () => move(-1));
  get('[data-after]').addEventListener('click', () => move(1));
  get('[data-defaults]').addEventListener('click', () => {
    draft = [...defaults];
    position = 0;
    select();
    alternatives();
    slots[0].focus();
    get('.quick-content').scrollTop = 0;
  });
  get('[data-apply]').addEventListener('click', () => {
    const changed = draft.join() !== initial.join();
    if (changed && initial.join() !== selection().join() && !window.confirm('其他标签页已更改首页入口，是否使用当前设置？')) return;
    dialog.close();
    if (!changed) return;
    choices.write(draft.join() === defaults.join() ? [] : draft, '首页入口已更新');
    page.dispatchEvent(new Event('quickchange'));
    refreshHome();
  });
  dialog.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  select();
  alternatives();
  page.append(dialog);
  dialog.showModal();
}

export function mount(page) {
  if (!page.isConnected) return;
  refreshHome();
  for (const edit of page.querySelectorAll('[data-quick-edit][hidden]')) {
    edit.addEventListener('click', () => editor(page));
    edit.hidden = false;
  }
}
