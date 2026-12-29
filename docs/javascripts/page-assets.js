/* 资源地址相对于本脚本，根目录和 GitHub Pages 子路径部署共用。
 * import() 只执行模块一次，模块各自订阅 document$ 处理回访和离开页面。 */
(function () {
  'use strict';

  // 部分浏览器只在首次访问时发出一次安装邀请。只在用户按下安装按钮时调用原生对话框。
  let offer;
  let added = false;
  const notifyInstall = () => document.querySelector('[data-offline]')?.dispatchEvent(new Event('ujn-install'));
  window.addEventListener('beforeinstallprompt', event => {
    if (typeof event.prompt !== 'function') return;
    if (document.querySelector('[data-campus-component=OfflinePanel]')) event.preventDefault();
    offer = event;
    added = false;
    notifyInstall();
  });
  window.addEventListener('appinstalled', () => {
    added = true;
    offer = null;
    notifyInstall();
  });
  const appInstall = {
    status: () => added ? 'installed' : offer ? 'available' : 'manual',
    async request() {
      const event = offer;
      if (!event) return;
      offer = null;
      const result = await event.prompt();
      return (result || await event.userChoice)?.outcome;
    },
  };

  // 缓存入口的绝对地址，避免即时换页后从新的子目录寻找同一份组件。
  const entry = document.querySelector('link[data-campus-ui]')?.href;
  const components = entry && import(entry).catch(error => {
    console.warn('Vue 资源暂时不可用，保留静态页面和基础操作', error);
    return null;
  });
  async function enhance(page, method, ...props) {
    if (!components) return false;
    try {
      const ui = await components;
      if (ui && page.isConnected) return await ui[method](page, ...props);
    } catch (error) {
      console.warn('组件未能启用，保留原页面', method, error);
    }
    return false;
  }

  // 只有不能绘制原生弹层、但支持带锚点的顶层弹窗时才加载替代控件。
  // 模块取不到时仍保留浏览器的选择器和系统配色。
  if ('showPopover' in HTMLElement.prototype && CSS.supports('position-area: bottom') &&
      !(CSS.supports('appearance: base-select') && CSS.supports('selector(select::picker(select))'))) {
    window.UJNSelects = root => import('./select-menu.js?v=20261226-4')
      .then(module => module.mount(root))
      .catch(error => console.warn('使用系统下拉框', error));
  }

  async function loadPageAssets() {
    const page = document.querySelector('.ujn-page');
    if (!page) return;
    function stylesheet(filename) {
      const style = page.parentElement?.querySelector('link[href*="/' + filename + '"]');
      return !style || style.sheet || new Promise(resolve => {
        style.addEventListener('load', () => resolve(true), { once: true });
        style.addEventListener('error', () => resolve(false), { once: true });
      });
    }
    // Material 的即时导航会先替换正文，再加载页内样式。WebKit 在此期间揭开编辑按钮
    // 会按未设尺寸的图标测量整页，导致工具栏跳动和重复布局。
    if (page.querySelector('[data-quick-edit]')) {
      await Promise.all([stylesheet('quick-access.css'), stylesheet('home.css')]);
      if (!page.isConnected) return;
    }
    const tabs = page.querySelector('.ujn-services-nav');
    async function guideTabs(tabs) {
      if (!tabs.hidden || await enhance(page, 'mountGuide', tabs) || !tabs.isConnected) return;
      tabs.addEventListener('click', event => {
        const selected = event.target.closest('button');
        if (!selected) return;
        for (const tab of tabs.querySelectorAll('button')) {
          tab.setAttribute('aria-pressed', String(tab === selected));
          document.getElementById(tab.getAttribute('aria-controls')).hidden = tab !== selected;
        }
      });
      tabs.hidden = false;
    }
    // 同一页可能同时含有地图、检索和清单。单个资源失败不应阻断其他工具。
    const grades = page.querySelector('[data-open-grades]');
    if (grades && !grades.dataset.bound) {
      grades.dataset.bound = 'true';
      grades.addEventListener('click', async () => {
        if (grades.hasAttribute('aria-busy')) return;
        grades.setAttribute('aria-busy', 'true');
        try {
          const mod = await import('./grade-import.js?v=20261229-1');
          const dialog = page.querySelector('[data-grade-dialog]');
          if (dialog?.isConnected && !await enhance(page, 'mountGradeReview', dialog, mod) && dialog.isConnected) {
            mod.openGrades(dialog);
          }
        } catch {
          const message = page.querySelector('[data-grade-status]');
          if (message) message.textContent = '暂时无法打开成绩单，请刷新重试。';
        } finally {
          grades.removeAttribute('aria-busy');
        }
      });
    }

    async function load(node, task) {
      if (!node) return;
      try {
        await task(node);
      } catch (error) {
        console.error('页面功能加载失败', error);
        if (!page.isConnected) return;
        const status = node.querySelector('[data-zc-loading], .gh-issues__status, [data-target-loading], [data-map-state], [data-schedule-loading], [data-pack-status], [data-backup-status], [data-study-loading]');
        if (status) status.textContent = '暂时无法加载，请刷新页面重试。';
      }
    }
    // 即时导航回访时脚本可能已经缓存，新的网格样式却还没生效。
    // 先并行加载两者，再显示结果。加载失败仍可使用正文里的学院列表或楼层原图。
    async function styled(node, filename, module, method) {
      const [available, feature] = await Promise.all([stylesheet(filename), module]);
      if (!available || !node.isConnected) return;
      if (method && await enhance(page, method, node, feature)) return;
      if (node.isConnected) await feature.mount(node);
    }
    await Promise.all([
      load(components && page, async () => {
        const [saved, personal] = await Promise.all([
          import('./saved.js?v=20261226-7'), import('./personal.js?v=20261226-1'),
        ]);
        if (await enhance(page, 'mountShell', saved, personal)) {
          const start = document.querySelector('[data-search-start]');
          const search = document.getElementById('__search');
          if (start && search && !start.dataset.bound) {
            start.dataset.bound = '1';
            const open = async () => {
              if (!search.checked || start.dataset.campusComponent || start.dataset.loading) return;
              start.dataset.loading = '1';
              try {
                const quick = await import('./quick-access.js?v=20261229-1');
                if (start.isConnected) await (await components)?.mountSearchStart(start, search, quick, saved);
              } catch (error) {
                console.warn('保留基础搜索入口', error);
              } finally { delete start.dataset.loading; }
            };
            search.addEventListener('change', open);
            open();
          }
          const menu = page.querySelector('details.ujn-mobile-toc');
          if (menu) await enhance(page, 'mountOutline', menu);
        }
      }),
      load(tabs, guideTabs),
      load(page.matches('.ujn-page--directory') && page, () => enhance(page, 'mountDirectory', window.UJNDirectory)),
      load(page.matches('.ujn-page--reading') && page.querySelector('table:not([class]) thead th:nth-child(4)'),
        () => enhance(page, 'mountTables')),
      load(page.dataset.pageSection === 'tools' && page.querySelector('.ujn-service-jumps'),
        async nav => enhance(page, 'mountCatalog', nav, await import('./saved.js?v=20261226-7'))),
      load(components && page.matches('.ujn-page--hub') &&
        page.querySelector(':scope > .ujn-topics, :scope > h2 + .ujn-place-list:not(.club-guides, [data-finder-browse])'), async () => {
        if (!['green-book', 'rules', 'site-guide'].includes(page.dataset.pageSection)) return;
        const places = page.dataset.pageSection === 'site-guide' &&
          await import('./campus-index.js?v=20261229-1').catch(() => null);
        await enhance(page, 'mountTopics', places?.filterPoints);
      }),
      load(page.querySelector('li[id^=entry-]'), async () => (await import('./clubs.js?v=20261226-8')).highlight()),
      load(page.querySelector('[data-club-finder]'), async host => {
        try {
          const [api, saved] = await Promise.all([
            import('./clubs.js?v=20261226-8'), import('./saved.js?v=20261226-7'),
          ]);
          if (await enhance(page, 'mountClubs', host, api, saved)) return;
        } catch { /* 弱网时保留完整的原始汇总和其他入口。 */ }
        const status = host.querySelector('[data-club-status]');
        if (status) status.hidden = false;
      }),
      load(page.querySelector('[data-quick-edit]'), async () => {
        const quick = await import('./quick-access.js?v=20261229-1');
        if (!await enhance(page, 'mountShortcuts', quick)) quick.mount(page);
      }),
      load(page.querySelector('[data-term-start]'), async term => {
        if (term.hasAttribute('data-ujn-timetable')) {
          const api = await import('./timetable.js?v=20261229-3');
          if (!await enhance(page, 'mountPlanner', term, api)) api.mount(term);
        } else if (term.hasAttribute('data-ujn-today')) {
          const calendar = await import('./calendar.js?v=20261229-5');
          if (!await enhance(page, 'mountAgenda', term, calendar)) {
            calendar.mount(term);
            // 组件未能加载时仍展示已经预载的校刊实景。图片失败则保留馆址链接。
            const scene = page.querySelector('.edition-fallback');
            const cover = document.head.querySelector('link[data-journal-cover]');
            if (scene?.isConnected && cover?.imageSrcset && document.documentElement.dataset.ujnTheme === 'journal') {
              const image = new Image();
              image.className = 'ujn-home-campus';
              image.alt = scene.getAttribute('aria-label');
              image.addEventListener('load', () => scene.replaceChildren(image), { once: true });
              image.sizes = cover.imageSizes;
              image.srcset = cover.imageSrcset;
            }
          }
        } else if (!await enhance(page, 'mountCalendar', term, () => import('./academic-calendar.js?v=20261229-2'))) {
          (await import('./calendar.js?v=20261229-5')).mount(term);
        }
      }),
      load(page.querySelector('[data-ujn-finder]'), async node => {
        if (node.dataset.ready) return;
        // 从详情返回时优先预留筛选区的位置，避免原目录短暂出现，误触后又进入中间页。
        const fallback = page.querySelector('[data-finder-browse]');
        if (fallback) fallback.hidden = true;
        node.inert = true;
        node.hidden = false;
        const pending = setTimeout(() => { if (fallback) fallback.hidden = false; }, 1800);
        try {
          const finder = await import('./finder.js?v=20261230-1');
          if (!await enhance(page, 'mountFinder', node, finder)) finder.mount(node);
        } finally {
          clearTimeout(pending);
          node.inert = false;
          node.hidden = !node.dataset.ready;
          if (node.hidden && fallback) fallback.hidden = false;
        }
      }),
      load(page.querySelector('[data-program-search]'), node =>
        styled(node, 'curriculum.css', import('./curriculum.js?v=20261229-1'), 'mountPrograms')),
      load(components && page.querySelector('[data-ujn-library]'), node => enhance(page, 'mountLibrary', node)),
      load(page.querySelector('[data-transfer-finder]'), node =>
        styled(node, 'transfer.css', import('./transfer.js?v=20261229-1'), 'mountReference')),
      load(page.querySelector('[data-history-link]'), async () =>
        (await import('./transfer.js?v=20261229-1')).historyLinks(page)),
      load(page.querySelector('[data-campus-map]'), node =>
        styled(node, 'campus-map.css', import('./campus-map.js?v=20261229-1'), 'mountMap')),
      load(page.querySelector('[data-room-plan]'), node =>
        styled(node, 'room-plan.css', import('./room-plan.js?v=20261229-1'), 'mountRooms')),
      load(page.querySelector('[data-arrival-progress]'), async () => {
        const api = await import('./arrival.js?v=20261229-1');
        const source = api.prepare(page);
        if (source && !await enhance(page, 'mountArrival', source)) api.mount(page);
      }),
      load(page.querySelector('[data-targets]'), async root => {
        const api = await import('./targets.js?v=20261229-2');
        if (!await enhance(page, 'mountTargets', root, api)) api.mount(root);
      }),
      load(page.querySelector('[data-offline]'), async node => {
        const offline = await import('./offline.js?v=20261227-2');
        if (!await enhance(page, 'mountOffline', node, offline, appInstall)) offline.mount(node);
      }),
      load(page.querySelector('[data-ujn-backup]'), async node => {
        const backup = await import('./backup.js?v=20261229-5');
        if (!await enhance(page, 'mountBackup', node, backup)) backup.mount(node);
      }),
      load(page.querySelector('[data-ujn-support]'), node =>
        styled(node, 'support.css', import('./support.js?v=20261229-1'), 'mountSupport')),
      load(page.querySelector('[data-ujn-study]'), node =>
        styled(node, 'study.css', import('./study.js?v=20261229-2'), 'mountStudy')),
      load(page.querySelector('[data-ujn-shelves]'), node =>
        styled(node, 'shelves.css', import('./shelves.js?v=20261229-1'), 'mountReference')),
      load(page.querySelector('[data-zc-calculator]'), async root => {
        await import('../assets/zongce-calculator/calculator-core.js?v=20261215-1');
        await import('../assets/zongce-calculator/calculator.js?v=20261229-1');
        if (components) await enhance(page, 'mountScoring', root);
      }),
      load(page.querySelector('#pet-deck'), async deck => {
        await import('../pets/gallery.js?v=20261229-3');
        if (components) await enhance(page, 'mountPets', deck, await import('./saved.js?v=20261226-7'));
      }),
      load(page.querySelector('a.glightbox'), async () => (await import('./photos.js?v=20261226-1')).mount(page)),
      load(page.querySelector('#ujn-changelog'), async node => {
        // 即时返回时先让原列表完成排版，再切换回上次离开时的结果和滚动位置。
        await stylesheet('community.css');
        if (!node.isConnected) return;
        if (!await enhance(page, 'mountUpdates', node) && node.isConnected && !node.dataset.paginationReady) {
          await import('./changelog.js?v=20261215-3');
        }
      }),
      load(page.querySelector('#gh-issues'), async host => {
        // 无法载入外站头像时显示原有的姓名首字母。
        for (const image of page.querySelectorAll('.ujn-contributor__portrait img')) {
          if (image.complete && !image.naturalWidth) image.hidden = true;
          else image.addEventListener('error', () => { image.hidden = true; }, { once: true });
        }
        const issues = await import('./github-issues.js?v=20261229-1');
        if (!await enhance(page, 'mountIssues', host, issues)) issues.mount(host);
      }),
      load(page.querySelector('[data-ujn-map]'), async () => {
        const { bindPlaceMaps } = await import('./place-maps.js?v=20261229-4');
        if (page.isConnected) bindPlaceMaps(page, (host, source) => enhance(page, 'mountPlacePreview', host, source));
      }),
    ]);
  }

  if (typeof document$ !== 'undefined') document$.subscribe(loadPageAssets);
  else loadPageAssets();
})();
