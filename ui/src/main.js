import 'element-plus/theme-chalk/base.css';
import 'element-plus/theme-chalk/el-icon.css';
import 'element-plus/theme-chalk/el-button.css';
import 'element-plus/theme-chalk/el-input.css';
import './styles/theme.css';
import { ref } from 'vue';
import { enhance, linkData, releaseDetached } from './runtime.js';
import TopNavigation from './components/TopNavigation.vue';
import MobileDock from './components/MobileDock.vue';
import ContextToolbar from './components/ContextToolbar.vue';
import SavedPanel from './components/SavedPanel.vue';
import { connectSearch } from './search.js';

export function mountShell(page, saved, personal) {
  releaseDetached();
  if (!page.isConnected) return false;
  connectSearch();
  const top = document.querySelector('.md-header .md-tabs .md-grid');
  if (top) enhance(top, TopNavigation, { links: linkData(top, 'a.md-tabs__link') });
  const dock = document.querySelector('.ujn-dock');
  if (dock) enhance(dock, MobileDock, { links: linkData(dock, ':scope > a'), saved });
  const context = page.querySelector('.ujn-context');
  if (context) {
    const preferences = personal.records('reader-v1', item => ['normal', 'large', 'larger'].includes(item?.size)
      && typeof item.loose === 'boolean');
    enhance(context, ContextToolbar, { links: linkData(context, ':scope > a'), saved, page, preferences });
  }
  const dialog = document.getElementById('ujn-saved');
  if (dialog && !dialog.open) enhance(dialog.querySelector('.ujn-saved__body'), SavedPanel, { saved, dialog });
  saved.bindPage();
  return true;
}

export async function mountShortcuts(page, api) {
  const edit = page.querySelector('[data-quick-edit]');
  const { default: QuickAccess } = await import('./components/QuickAccess.vue');
  if (!edit?.isConnected) return false;
  const grid = page.querySelector('.ujn-home-quick');
  const root = grid || document.createElement('div');
  if (!grid) edit.parentElement.after(root);
  return enhance(root, QuickAccess, { page, edit, api, hasGrid: Boolean(grid) }, { replace: Boolean(grid) });
}

export async function mountGuide(page, group) {
  const items = [...group.querySelectorAll('button')].map(button => ({
    panel: page.querySelector('#' + button.getAttribute('aria-controls')), title: button.textContent.trim(),
  }));
  if (!items.length || items.some(item => !item.panel)) return false;
  const { default: GuideTabs } = await import('./components/GuideTabs.vue');
  return enhance(group, GuideTabs, { group, items });
}

export async function mountAgenda(page, term, calendar) {
  const { default: DayAgenda } = await import('./components/DayAgenda.vue');
  if (!page.isConnected) return false;
  calendar.mount(term, (panel, source) => {
    const today = ref(source.today);
    const timetable = panel.querySelector('.ujn-home-heading a').href;
    const calendarURL = panel.querySelector('[data-agenda-preview] a').href;
    if (enhance(panel, DayAgenda, { today, source, panel, timetable, calendarURL })) {
      return date => { today.value = date; };
    }
  });
  return true;
}

export async function mountCatalog(page, nav) {
  const { default: ServiceCatalog } = await import('./components/ServiceCatalog.vue');
  if (!page.isConnected) return false;
  const host = document.createElement('section');
  host.setAttribute('aria-label', '查找服务');
  host.dataset.pagefindIgnore = '';
  nav.before(host);
  return enhance(host, ServiceCatalog, { page, nav });
}

export async function mountClubs(page, host, api, saved) {
  const archive = page.querySelector('[data-club-archive]')?.href;
  if (!archive) return false;
  const [{ default: ClubFinder }, rows] = await Promise.all([
    import('./components/ClubFinder.vue'), api.directory(),
  ]);
  return enhance(host, ClubFinder, { rows, api, saved, archive, host });
}

export async function mountTables(page) {
  const [{ default: TableReader }, { describeTable, readTable }] = await Promise.all([
    import('./components/TableReader.vue'), import('./tables.js'),
  ]);
  if (!page.isConnected) return false;
  // 小屏的列表比原表更高。直接进入后续章节时，保留已定位好的标题。
  let target;
  if (location.hash) {
    try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { /* 无效片段 */ }
  }
  const top = target && page.contains(target) && target.getBoundingClientRect().top;
  for (const table of page.querySelectorAll('table:not([class],[data-table-view])')) {
    const source = readTable(table);
    if (!source) continue;
    const host = document.createElement('div');
    host.dataset.pagefindIgnore = '';
    (table.closest('.md-typeset__scrollwrap') || table).before(host);
    if (!enhance(host, TableReader, { source, title: describeTable(table, page) })) host.remove();
  }
  if (top > 0 && top < 230 && Math.abs(target.getBoundingClientRect().top - top) > 2) {
    target.scrollIntoView();
  }
  return true;
}
