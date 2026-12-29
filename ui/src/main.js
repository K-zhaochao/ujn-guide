import 'element-plus/theme-chalk/base.css';
import 'element-plus/theme-chalk/el-icon.css';
import 'element-plus/theme-chalk/el-button.css';
import 'element-plus/theme-chalk/el-input.css';
import './styles/theme.css';
import './styles/appearances.css';
import './styles/readership.css';
import './styles/endfield/controls.css';
import './styles/endfield/panels.css';
import './styles/endfield/navigation.css';
import './styles/endfield/catalogue.css';
import './styles/endfield/schedule.css';
import './styles/endfield/tools.css';
import './styles/endfield/reading.css';
import './styles/endfield/motion.css';
import { h, ref, shallowRef } from 'vue';
import { enhance, linkData, releaseDetached } from './runtime.js';
import TopNavigation from './components/TopNavigation.vue';
import AppSettings from './components/AppSettings.vue';
import { validAppearance } from '../../docs/javascripts/appearance.js';
import MobileDock from './components/MobileDock.vue';
import ContextToolbar from './components/ContextToolbar.vue';
import SavedPanel from './components/SavedPanel.vue';
import { connectSearch } from './search.js';
import { updateNavigation } from './endfield.js';
import { endpoint } from './reading-preference.js';

// 异步内容改变上方的文档高度时，保持已经定位到的章节可见。不抢回已经移动的视口。
function keepHeading(page) {
  let target;
  if (location.hash) {
    try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { /* 无效片段 */ }
  }
  const top = target && page.contains(target) && target.getBoundingClientRect().top;
  return () => {
    if (top > 0 && top < 230 && target.isConnected && Math.abs(target.getBoundingClientRect().top - top) > 2) {
      target.scrollIntoView?.();
    }
  };
}

let menuWidth;
function enableMenu() {
  const nav = document.querySelector('.md-sidebar--primary .md-nav--primary');
  const drawer = document.getElementById('__drawer');
  if (!nav || !drawer || !window.matchMedia) return;
  if (!menuWidth) {
    menuWidth = window.matchMedia('(max-width: 76.234375em)');
    menuWidth.addEventListener?.('change', enableMenu);
  }
  if (menuWidth.matches) import('./drawer.js').then(({ attach }) => attach(nav, drawer))
    .catch(error => console.warn('使用原有网站导航', error));
}

export function mountShell(page, saved, personal) {
  releaseDetached();
  if (!page.isConnected) return false;
  connectSearch();
  enableMenu();
  const settings = document.querySelector('.md-header [data-settings-host]');
  if (settings) enhance(settings, AppSettings, { store: personal.records('appearance-v1', validAppearance) });
  const top = document.querySelector('.md-header .md-tabs .md-grid');
  if (top) enhance(top, TopNavigation, { links: linkData(top, 'a.md-tabs__link') });
  const dock = document.querySelector('.ujn-dock');
  if (dock) enhance(dock, MobileDock, { links: linkData(dock, ':scope > a'), saved });
  updateNavigation();
  const context = page.querySelector('.ujn-context');
  if (context) {
    const preferences = personal.records('reader-v1', item => ['normal', 'large', 'larger'].includes(item?.size)
      && typeof item.loose === 'boolean');
    enhance(context, ContextToolbar, { links: linkData(context, ':scope > a'), saved, page, preferences });
  }
  const dialog = document.getElementById('ujn-saved');
  if (dialog && !dialog.open) enhance(dialog.querySelector('.ujn-saved__body'), SavedPanel, { saved, dialog });
  saved.bindPage();
  const history = page.querySelector('[data-maintained-since]');
  if (history) {
    const firstDay = Date.parse(history.dataset.maintainedSince + 'T00:00:00+08:00');
    const days = Math.floor((Date.now() - firstDay) / 86400000);
    if (days > 0) history.textContent = '已共同维护 ' + days + ' 天';
  }
  const stats = page.querySelector('[data-readership]');
  if (endpoint && stats && !stats.dataset.campusComponent) {
    import('./components/Readership.vue').then(({ default: Readership }) => {
      if (page.isConnected) enhance(stats, Readership, { page, id: stats.dataset.readership });
    }).catch(() => {}); // 统计资源失败不打断正文和目录。
  }
  return true;
}

export async function mountPrograms(page, root, api) {
  return (await import('./resources.js')).programs(root, api);
}

export async function mountReference(page, root, api) {
  return (await import('./resources.js')).reference(root, api);
}

export async function mountLibrary(page, root) {
  const { default: CourseLibrary } = await import('./components/CourseLibrary.vue');
  const host = root.querySelector('.ujn-library__panel');
  if (!host?.isConnected) return false;
  function show() {
    // 读取较慢时不打断已经在输入、使用选择器或浏览结果的同学。
    if (!host.isConnected || host.contains(document.activeElement) && !document.activeElement.matches('.ujn-library__retry')) return false;
    return enhance(host, CourseLibrary, { api: root.ujnCatalogue });
  }
  if (root.ujnCatalogue) return show();
  root.addEventListener('ujn-catalogue-ready', show, { once: true });
  return true;
}

export async function mountPlacePreview(page, host, source) {
  const { default: PlacePreview } = await import('./components/PlacePreview.vue');
  if (!page.isConnected || !host.closest('details')?.open) return false;
  return enhance(host, PlacePreview, { source });
}

export async function mountMap(page, root, map) {
  const { default: MapControls } = await import('./components/MapControls.vue');
  const host = root.querySelector('.map-toolbar');
  if (!host?.isConnected || root.dataset.mounted) return false;
  await map.mount(root, api => {
    const state = shallowRef({ campus: '', hits: [], term: '', group: '' });
    const active = shallowRef(null);
    if (!enhance(host, MapControls, { source: { api, state, active } })) return null;
    return {
      results(snapshot) { state.value = snapshot; },
      select(point) { active.value = point; },
    };
  });
  return true;
}

export async function mountRooms(page, root, rooms) {
  const { default: RoomControls } = await import('./components/RoomControls.vue');
  const host = root.querySelector('.room-controls');
  if (!host?.isConnected || root.dataset.ready) return false;
  rooms.mount(root, api => {
    const current = shallowRef(null);
    const query = ref('');
    if (!enhance(host, RoomControls, { source: { api, current, query } })) return null;
    return { update(target, value) {
      current.value = target;
      if (value !== null) query.value = value;
    } };
  });
  return true;
}

export async function mountPets(page, deck, saved) {
  return (await import('./pets.js')).attach(page, deck, saved);
}

export async function mountSearchStart(host, search, quick, saved) {
  const { default: SearchStart } = await import('./components/SearchStart.vue');
  return enhance(host, SearchStart, { search, quick, saved });
}

export async function mountIssues(page, host, issues) {
  const { default: IssueBoard } = await import('./components/IssueBoard.vue');
  const form = host.querySelector('form.gh-composer');
  if (!host.isConnected || !form || host.contains(document.activeElement)) return false;
  const title = form.elements.namedItem('title');
  const body = form.elements.namedItem('body');
  const mirror = form.querySelector('a');
  if (!title || !body || !mirror) return false;
  const initial = {
    title: title.value, titleHint: title.placeholder, body: body.value, bodyHint: body.placeholder,
    mirror: mirror.href, mirrorText: mirror.textContent, hint: form.querySelector('.gh-composer__hint')?.textContent,
    state: host.dataset.state === 'closed' ? 'closed' : 'open',
  };
  issues.mount(host, api => enhance(host, IssueBoard, { api, initial }));
  return true;
}

export async function mountGradeReview(page, dialog, grades) {
  const { default: GradeReview } = await import('./components/GradeReview.vue');
  if (!dialog.isConnected) return false;
  grades.openGrades(dialog, (host, api) => {
    const data = ref(null);
    // 关闭或重选时卸载整张明细，释放搜索词、课程和撤销记录。
    const panel = { name: 'GradeReview', render: () => data.value && h(GradeReview, { api, data: data.value }) };
    if (!enhance(host, panel)) return null;
    return {
      show(rows, groups) { data.value = { rows, groups }; },
      clear() { data.value = null; },
    };
  });
  return true;
}

export async function mountScoring(page, root) {
  return (await import('./scoring.js')).attach(root);
}

export async function mountBackup(page, root, backup) {
  const { default: BackupPanel } = await import('./components/BackupPanel.vue');
  if (!root.isConnected || root.dataset.mounted) return false;
  backup.mount(root, api => enhance(root, BackupPanel, { api }));
  return true;
}

export async function mountSupport(page, root, support) {
  const { default: SupportDraft } = await import('./components/SupportDraft.vue');
  if (!root.isConnected || root.dataset.supportReady) return false;
  support.mount(root, api => {
    const mode = ref('');
    const source = { api, mode };
    if (!enhance(api.composer, SupportDraft, { source })) return null;
    return { show(value) { mode.value = value; }, focus() { source.focus(); } };
  });
  return true;
}

export async function mountStudy(page, root, study) {
  const { default: StudyPlanner } = await import('./components/StudyPlanner.vue');
  const host = root.querySelector('[data-study-ready]');
  if (!host?.isConnected || root.dataset.studyMounted) return false;
  const read = key => {
    const field = host.querySelector('[data-study-' + key + ']');
    return { value: +field.value, options: [...field.options].map(o => ({ value: +o.value, label: o.textContent })) };
  };
  const source = {
    duration: read('duration'), walk: read('walk'), reserve: host.querySelector('.study-reserve').href,
    reminder: host.querySelector('[data-study-add]').nextElementSibling.textContent,
  };
  study.mount(root, api => enhance(host, StudyPlanner, { api, source }));
  return true;
}

export async function mountPlanner(page, root, api) {
  const { connect } = await import('./planner.js');
  const panel = root.querySelector('[data-planner-panel]');
  if (!panel?.isConnected || root.dataset.mounted) return false;
  api.mount(root, controls => connect(panel, controls));
  return true;
}

export async function mountArrival(page, source) {
  const { default: ArrivalChecklist } = await import('./components/ArrivalChecklist.vue');
  const panel = source?.panel;
  if (!panel?.isConnected || panel.dataset.ready || !enhance(panel, ArrivalChecklist, { source })) return false;
  panel.dataset.ready = 'true';
  panel.hidden = false;
  return true;
}

export async function mountTargets(page, root, api) {
  const { default: GradeTargets } = await import('./components/GradeTargets.vue');
  const layout = root.querySelector('.target-layout');
  const ready = root.querySelector('[data-target-ready]');
  const loading = root.querySelector('[data-target-loading]');
  if (!layout || !ready || !loading || !root.isConnected || root.dataset.mounted || !api.plans) return false;
  if (!enhance(layout, GradeTargets, { root, api })) return false;
  root.dataset.mounted = 'true';
  loading.hidden = true;
  ready.hidden = false;
  return true;
}

export async function mountDirectory(page, api) {
  const source = api?.source?.(page);
  if (!source?.form.isConnected) return false;
  const { default: DirectoryFilter } = await import('./components/DirectoryFilter.vue');
  if (!source.form.isConnected || source.form.contains(document.activeElement)) return false;
  // Firefox 有时会在置顶科室定位后才换上筛选栏，不能依赖浏览器自动补偿高度。
  const align = keepHeading(page);
  if (!enhance(source.form, DirectoryFilter, { source })) return false;
  align();
  return true;
}

export async function mountOutline(page, menu) {
  if (typeof HTMLDialogElement !== 'function' || !HTMLDialogElement.prototype.showModal ||
      !window.matchMedia || !window.CSS?.supports('selector(:has(*))')) return false;
  const dock = document.querySelector('.ujn-dock[data-campus-component=MobileDock]');
  if (!menu?.isConnected || !dock || page.querySelector('[data-outline-host]')) return false;
  const { default: PageOutline } = await import('./components/PageOutline.vue');
  if (!dock.isConnected || !menu.isConnected || page.querySelector('[data-outline-host]')) return false;
  const host = document.createElement('div');
  host.dataset.outlineHost = '';
  host.dataset.pagefindIgnore = '';
  page.append(host);
  if (enhance(host, PageOutline, { page, menu, dock })) return true;
  host.remove();
  return false;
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
  const [{ default: DayAgenda }, { default: HomeScene }] = await Promise.all([
    import('./components/DayAgenda.vue'), import('./components/HomeScene.vue'),
  ]);
  if (!page.isConnected) return false;
  calendar.mount(term, (panel, source) => {
    const today = ref(source.today);
    const timetable = panel.querySelector('.ujn-home-heading a').href;
    const calendarURL = panel.querySelector('[data-agenda-preview] a').href;
    const location = shallowRef(null);
    if (enhance(panel, DayAgenda, { today, source, panel, timetable, calendarURL, location })) {
      enhance(page.querySelector('[data-home-scene]'), HomeScene, { source, location });
      return date => { today.value = date; };
    }
  });
  return true;
}

export async function mountCalendar(page, root, loadSource) {
  if (!page.isConnected || !root?.isConnected || root.dataset.weekReady) return false;
  const viewer = root.querySelector('[data-week-view]');
  const switches = root.querySelector('[data-term-switch]');
  if (!viewer || !switches) return false;
  const [{ default: SchoolCalendar }, { calendarSource }] = await Promise.all([
    import('./components/SchoolCalendar.vue'), loadSource(),
  ]);
  if (!viewer.isConnected || root.dataset.weekReady) return false;
  const source = calendarSource(root);
  const align = keepHeading(page);
  if (!source || !enhance(viewer, SchoolCalendar, { source, root, switches })) return false;
  // 沿用原始导出表单及事件，未能加载 Vue 时原周历仍可用。
  viewer.append(source.dialog);
  viewer.setAttribute('aria-label', '按周或按月查看校历');
  root.dataset.weekReady = 'true';
  viewer.hidden = false;
  align();
  return true;
}

export async function mountTopics(page, filterPlaces) {
  const [{ default: TopicIndex }, { topicSource }] = await Promise.all([
    import('./components/TopicIndex.vue'), import('./services.js'),
  ]);
  if (!page.isConnected || page.querySelector('[data-campus-component=TopicIndex]')) return false;
  const source = topicSource(page);
  if (!source) return false;
  const host = document.createElement('section');
  host.setAttribute('role', 'search');
  host.setAttribute('aria-label', '筛选本页' + source.noun);
  host.dataset.pagefindIgnore = '';
  source.before.before(host);
  if (enhance(host, TopicIndex, { page, source, filterPlaces })) return true;
  host.remove();
  return false;
}

export async function mountCatalog(page, nav, saved) {
  const { default: ServiceCatalog } = await import('./components/ServiceCatalog.vue');
  if (!page.isConnected) return false;
  const host = document.createElement('section');
  host.setAttribute('aria-label', '查找服务');
  host.dataset.pagefindIgnore = '';
  nav.before(host);
  return enhance(host, ServiceCatalog, { page, nav, saved });
}

export async function mountUpdates(page, host) {
  if (!host?.isConnected || host.dataset.paginationReady) return false;
  const { default: UpdateHistory } = await import('./components/UpdateHistory.vue');
  const list = host.querySelector('.ujn-changelog__list');
  const nav = host.querySelector('[data-change-pagination]');
  if (!page.isConnected || !host.isConnected || host.dataset.paginationReady || !nav ||
      !list?.querySelector('[data-change-item]')) return false;
  const controls = document.createElement('div');
  list.before(controls);
  if (!enhance(controls, UpdateHistory, { host, list, nav })) {
    controls.remove();
    return false;
  }
  host.dataset.paginationReady = '1';
  return true;
}

export async function mountOffline(page, host, offline, app) {
  if (!host?.isConnected || host.dataset.mounted) return false;
  const { default: OfflinePanel } = await import('./components/OfflinePanel.vue');
  const logo = host.querySelector('.ujn-app-icon')?.src;
  const logoWebp = host.querySelector('.offline-intro source[type="image/webp"]')?.srcset;
  const title = host.querySelector('.offline-intro strong')?.textContent.trim();
  const guide = page.querySelector('[data-install-guide][id]');
  const manual = guide && '#' + guide.id;
  if (!host.isConnected || host.dataset.mounted || !logo || !title) return false;
  if (!enhance(host, OfflinePanel, { host, manager: offline.manager, format: offline.size, app, logo, logoWebp, title, manual })) {
    return false;
  }
  host.dataset.mounted = 'true';
  return true;
}

export async function mountFinder(page, host, finder) {
  const { default: CampusFinder } = await import('./components/CampusFinder.vue');
  if (!host.isConnected || host.dataset.ready) return false;
  const source = finder.finderSource(host);
  const align = keepHeading(page);
  if (!source || !enhance(host, CampusFinder, { host, source })) return false;
  host.setAttribute('role', 'search');
  host.setAttribute('aria-label', source.label);
  host.dataset.ready = 'true';
  host.hidden = false;
  align();
  return true;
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
  const align = keepHeading(page);
  for (const table of page.querySelectorAll('table:not([class],[data-table-view])')) {
    const source = readTable(table);
    if (!source) continue;
    const host = document.createElement('div');
    host.dataset.pagefindIgnore = '';
    (table.closest('.md-typeset__scrollwrap') || table).before(host);
    if (!enhance(host, TableReader, { source, title: describeTable(table, page) })) host.remove();
  }
  align();
  return true;
}
