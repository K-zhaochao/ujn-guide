/* 保留 Material 的原生复选框和无脚本导航。窄屏时只在当前展开的层级内移动焦点。 */
(function () {
  'use strict';
  // 窄屏正文目录已随页面一起生成，包括即时导航替换过来的内容。
  document.addEventListener('click', event => {
    const link = event.target.closest?.('.ujn-mobile-toc a');
    if (link) link.closest('details').open = false;
  });
  const drawer = document.getElementById('__drawer');
  const fallback = document.querySelector('.md-header label[for="__drawer"]');
  if (!drawer || !fallback) return;
  const narrow = matchMedia('(max-width: 76.234375em)');
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.title = fallback.title;
  trigger.className = fallback.className;
  trigger.dataset.ujnMenu = '';
  trigger.append(...fallback.childNodes);
  fallback.replaceWith(trigger);
  trigger.addEventListener('click', () => drawer.click());

  let root, sidebar;
  let previousPath = location.pathname;
  function customMenu() {
    return narrow.matches && root?.querySelector(':scope > [data-campus-component="MobileMenu"]');
  }
  function level() {
    let current = root;
    let child;
    while ((child = current?.querySelector(':scope > ul > li > input:checked ~ nav'))) current = child;
    return current;
  }
  function links() {
    const menu = customMenu();
    if (menu) return [...menu.querySelectorAll('a[href], button:not(:disabled), input')]
      .filter(node => node.tabIndex >= 0 && node.getClientRects().length);
    const current = level();
    if (!current) return [];
    return [...current.querySelectorAll('a[href], [role="button"]')].filter(el =>
      el.closest('nav') === current && el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
  }
  function opened() {
    return narrow.matches && drawer.checked;
  }
  // 直达列表末尾的楼栋或制度时，只滚动左栏，保留正文锚点和浏览器的返回位置。
  function revealRelated() {
    const current = sidebar.querySelector('.ujn-related [aria-current="page"]');
    const panel = current?.closest('.md-sidebar__scrollwrap');
    if (!panel || narrow.matches || !panel.clientHeight) return;
    const { top, bottom } = current.getBoundingClientRect();
    const view = panel.getBoundingClientRect();
    if (bottom > view.bottom) panel.scrollTop += bottom - view.bottom + 6;
    else if (top < view.top) panel.scrollTop -= view.top - top + 6;
  }
  // 地点和电话的右下角都是高频操作。窄屏将原回顶键放进页头，避免遮住地图和拨号。
  function placeBackToTop() {
    const actions = document.querySelector('.ujn-header-actions');
    const main = document.querySelector('.md-main');
    if (!actions || !main) return;
    const pinned = actions.querySelector('.md-top');
    const incoming = main.querySelector(':scope > .md-top');
    // 即时导航会替换正文并产生新按钮，页头则跨页保留。
    if (incoming) pinned?.remove();
    if (narrow.matches && main.querySelector('[data-ujn-finder]')) {
      if (incoming) actions.prepend(incoming);
    } else if (pinned && !incoming) main.append(pinned);
  }
  function sync() {
    if (!root) return;
    const open = opened();
    sidebar.inert = narrow.matches && !open;
    if (!narrow.matches) requestAnimationFrame(revealRelated);
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      sidebar.setAttribute('role', 'dialog');
      sidebar.setAttribute('aria-label', '网站导航');
      sidebar.setAttribute('aria-modal', 'true');
    } else {
      sidebar.removeAttribute('role');
      sidebar.removeAttribute('aria-label');
      sidebar.removeAttribute('aria-modal');
    }
  }

  function mount() {
    placeBackToTop();
    root = document.querySelector('.md-nav--primary');
    if (!root) return;
    sidebar = root.closest('.md-sidebar--primary') || root.parentElement;
    sidebar.id = 'ujn-site-navigation';
    trigger.setAttribute('aria-controls', sidebar.id);
    // 栏目索引旁的箭头常常不含文字，使用真实栏目标题为各层导航和返回操作命名。
    root.querySelectorAll('nav').forEach(nav => {
      const label = nav.querySelector(':scope > label.md-nav__title');
      if (!label) return;
      const name = label.textContent.trim();
      nav.removeAttribute('aria-labelledby');
      nav.setAttribute('aria-label', name + '子目录');
      const opener = document.getElementById(label.htmlFor + '_label')
        || label.control?.parentElement.querySelector(':scope > label');
      for (const control of [label, opener]) {
        const icon = control?.querySelector('.md-nav__icon');
        if (!icon) continue;
        control.tabIndex = -1;
        icon.tabIndex = 0;
        icon.setAttribute('role', 'button');
        icon.setAttribute('aria-label', control === label ? '从' + name + '返回上级' : '展开或收起' + name);
      }
    });
    document.querySelectorAll('.md-code__nav').forEach((nav, i) => nav.setAttribute('aria-label', '代码块 ' + (i + 1) + ' 操作'));
    if (location.pathname !== previousPath) {
      const status = document.querySelector('[data-navigation-status]');
      if (status) status.textContent = document.title;
      previousPath = location.pathname;
    }
    sync();
  }

  drawer.addEventListener('change', () => {
    sync();
    if (opened()) links()[0]?.focus({ preventScroll: true });
    else if (narrow.matches) trigger.focus({ preventScroll: true });
  });
  document.addEventListener('change', event => {
    const control = event.target;
    if (!opened() || !control.matches('.md-nav__toggle')) return;
    const from = document.getElementById(control.id + '_label')?.querySelector('[role=button]');
    const target = control.checked ? links()[0] : from || links()[0];
    target?.focus({ preventScroll: true });
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing) return;
    const icon = event.target.closest?.('.md-nav__icon[role="button"]');
    if (icon && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      icon.closest('label')?.click();
      return;
    }
    if (!opened()) return;
    if (event.key === 'ArrowLeft' && event.target.matches('input, textarea')) return;
    if (event.key === 'Escape' || event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      const current = level();
      const menu = customMenu();
      const back = menu && menu.querySelector('[data-menu-back]');
      if (event.key === 'ArrowLeft' && back) back.click();
      else if (!menu && event.key === 'ArrowLeft' && current && current !== root) current.querySelector(':scope > label')?.click();
      else drawer.click();
    } else if (event.key === 'Tab') {
      const controls = links();
      if (!controls.length) return;
      event.preventDefault();
      const index = controls.indexOf(document.activeElement);
      const offset = event.shiftKey ? -1 : 1;
      controls[(index + offset + controls.length) % controls.length].focus();
    }
  }, true);
  narrow.addEventListener('change', () => {
    placeBackToTop();
    sync();
  });
  if (typeof document$ !== 'undefined') document$.subscribe(mount);
  else mount();
})();
