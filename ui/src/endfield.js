import { watch } from 'vue';
import { theme } from './appearance.js';

// 键盘、选单或横滑都能换周。监听实际起始日，不会因分钟刷新或切回主题重播。
export function usePeriodMotion(strip, first) {
  watch(() => theme.value === 'endfield' ? first() : null, (next, prior, cleanup) => {
    const target = strip.value;
    if (prior == null || next == null || !target?.animate ||
        !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return;
    const shift = next > prior ? '12px' : '-12px';
    const animation = target.animate([
      { translate: shift + ' 0', opacity: .66 },
      { translate: '0 0', opacity: 1 },
    ], { duration: 265, easing: 'cubic-bezier(.22,1,.36,1)' });
    cleanup(() => animation.cancel());
  }, { flush: 'post' });
}

// 即时导航会换掉正文和底栏。所有交互增强跟随当前主题，原有控件仍负责选中、保存和提交。
const groups = [
  '.ujn-switch', '.mode-switch [role=group]', '.room-floors', '.plan-views', '.school-modes',
  '.study-campus', '.map-groups', '.resource-types', '.club-campus', '.pet-modes', '.service-categories', '.ujn-change-filter',
  '.support-nav', '.transfer-methods', '.issue-tabs', '.table-view', '.bookmark-groups', '.flea-tabs', '#ujn-search-filters',
  '.ujn-agenda-strip', '.plan-filters [role=group]', '.plan-dates', '.study-days', '.ujn-services-nav', '.start-options',
].join(',');
const selected = ':scope > :is(button,a):is([aria-pressed=true],[aria-selected=true],[aria-current]:not([aria-current=false]))';
const results = [
  ['.pet-modes', '#pet-deck .pet-card'],
  ['.service-categories', '.ujn-page .ujn-browse li, .ujn-page .ujn-topics a'],
  ['.club-campus,.club-groups', '.club-matches > *'],
  ['.ujn-services-nav', '.ujn-service-links:not([hidden]) > *'],
  ['.start-options', ':is(.start-grid,.start-saved) > *'],
  ['.ujn-change-filter', '.ujn-change'],
  ['.plan-views,.plan-dates,.plan-filters [role=group]', '[data-events] > :is(.plan-day-entry,.plan-column,.plan-row,.plan-empty)'],
  ['.ujn-agenda-strip', '.ujn-agenda-summary,.agenda-day-list li'],
  ['.school-modes,.school-dates,.ujn-term-switch', '.school-day > :is(.school-event,ol,ul),.school-upcoming'],
  ['.finder-scopes,.finder-types', '.finder-results > *'],
  ['.support-nav', '.support-panel:not([hidden]) > *'],
  ['.map-groups', '.map-results > button'],
  ['.resource-types', '.ujn-library__course, .shelf-level article, .ujn-program-result, .ujn-transfer-school'],
  ['.study-days,.study-campus', '.study-gaps > *'],
];
const panels = 'dialog.ujn-dialog,dialog.ai-settings-overlay';
const dismissible = 'dialog:is(.campus-settings,.reading-preferences,.outline-sheet,.ujn-saved)';
let navigate;
export function updateNavigation() { navigate?.(); }

// 使用组内坐标，不受页面滚动、横向滚动区或即将卸载的旧元素影响。
function measure(group) {
  const active = group?.querySelector(selected);
  if (!active) return;
  const { left, top, width, height } = active.getBoundingClientRect();
  if (!width || !height) return;
  const outer = group.getBoundingClientRect();
  return {
    x: left - outer.left + group.scrollLeft - group.clientLeft,
    y: top - outer.top + group.scrollTop - group.clientTop,
    width, height,
  };
}

function animateSelections(listen, reduced) {
  const running = new Map();
  const entering = new Set();
  let lastDock;
  const props = ['x','y','w','h','dx','dy','scale'];

  function slide(group, from, to) {
    if (!from || !to || reduced.matches || !group.isConnected) return;
    const dx = from.x - to.x, dy = from.y - to.y;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    const line = group.matches('.start-options,.ujn-services-nav');
    const values = [to.x, to.y, to.width, to.height, dx, dy, from.width / to.width];
    if (running.has(group)) {
      running.get(group)();
      // 快速连续点选时，保证前一个伪元素的动画已经移除，再从上个实际选项启动。
      void group.offsetWidth;
    }
    props.forEach((name, i) => group.style.setProperty('--glide-' + name, values[i] + (name === 'scale' ? '' : 'px')));
    // 不插入额外的子节点，保留快捷键、Tab 顺序和按钮点击区域。
    group.dataset.fieldSlide = line ? 'line' : 'block';
    function clear() {
      clearTimeout(timer);
      group.removeEventListener('animationend', ended);
      delete group.dataset.fieldSlide;
      for (const name of props) group.style.removeProperty('--glide-' + name);
      running.delete(group);
    }
    function ended(event) {
      if (event.target === group && event.animationName === 'ujn-field-slide') clear();
    }
    group.addEventListener('animationend', ended);
    // 防止切页、后台标签或系统禁用动画时收不到 animationend。
    const timer = setTimeout(clear, 680);
    running.set(group, clear);
  }

  function reveal(scope, selector) {
    if (!Element.prototype.animate || reduced.matches) return;
    let shown = 0;
    for (const item of scope.querySelectorAll(selector)) {
      const { top, bottom, width } = item.getBoundingClientRect();
      if (!width || bottom <= 0 || top >= innerHeight) continue;
      const anim = item.animate([
        { opacity: .58, translate: '-7px 0' },
        { opacity: 1, translate: '0 0' },
      ], { duration: 235, delay: shown * 45, fill: 'backwards', easing: 'cubic-bezier(.22,1,.36,1)' });
      entering.add(anim);
      anim.onfinish = anim.oncancel = () => entering.delete(anim);
      if (++shown === 5) break;
    }
  }

  // 在 Vue/原生表单处理事件前读取起点，下一帧读取更新后的真实尺寸。
  const pending = new Map();
  function change(event) {
    if (reduced.matches || event.type === 'keydown' && !event.key.startsWith('Arrow')) return;
    // 首页和课表横滑会直接换日，不一定产生 click。
    const swipe = event.type === 'touchend';
    const target = swipe
      ? event.target.closest?.('.plan-week,.ujn-agenda-strip')?.querySelector(':is(.plan-dates:not([hidden]),.ujn-agenda-strip) [aria-pressed=true]')
      : event.target.closest?.('a,button');
    if (!target) return;
    const dock = target.closest('.ujn-dock');
    if (dock) {
      // 横竖屏变化或目录按钮追加后，以点击瞬间的尺寸为准。
      lastDock = measure(dock);
      return;
    }
    const group = target.closest(groups + ',.club-groups,.school-dates,.finder-types');
    if (!group || target.disabled || pending.has(group)) return;
    const before = measure(group);
    const first = group.matches('.plan-dates') && group.querySelector('time')?.dateTime;
    const active = group.querySelector(selected);
    const result = results.find(([filter]) => group.matches(filter));
    const frame = requestAnimationFrame(() => {
      pending.delete(group);
      if (!group.isConnected || reduced.matches) return;
      if (active && active === group.querySelector(selected)) return;
      // 周日滑到周一时已经有整周翻页反馈，避免选中块反方向穿过整行。
      if (!first || first === group.querySelector('time')?.dateTime) slide(group, before, measure(group));
      if (result) reveal(group.closest('dialog,.ujn-page,.md-search') || group, result[1]);
    });
    pending.set(group, frame);
  }
  listen(document, 'click', change);
  listen(document, 'keydown', change);
  listen(document, 'touchend', change);
  function onNavigate() {
    const dock = document.querySelector('.ujn-dock');
    if (!dock) return;
    const next = measure(dock);
    slide(dock, lastDock, next);
    lastDock = next;
  }
  navigate = onNavigate;
  onNavigate();

  function stop() {
    pending.forEach(cancelAnimationFrame);
    pending.clear();
    for (const reset of running.values()) reset();
    for (const anim of entering) anim.cancel();
    entering.clear();
    lastDock = undefined;
  }
  if (reduced.addEventListener) listen(reduced, 'change', stop);
  return () => { navigate = null; stop(); };
}

// 移动端只允许从非编辑面板的标题栏下拉。表单、相册、正文滚动和系统返回键沿用原行为。
function sheets(listen, reduced) {
  const viewport = window.visualViewport;
  const small = window.matchMedia('(max-width: 700px)');
  let drag;
  function keyboard() {
    const offset = viewport ? innerHeight - viewport.height - viewport.offsetTop : 0;
    const raised = small.matches && viewport && offset > 90 && viewport.scale === 1;
    for (const dialog of document.querySelectorAll(':is(' + panels + ')[open]')) {
      if (dialog.matches(dismissible)) dialog.toggleAttribute('data-field-sheet', small.matches);
      if (raised) {
        dialog.style.setProperty('--field-viewport', Math.max(1, viewport.height - 10) + 'px');
        dialog.style.setProperty('--field-keyboard', offset + 'px');
      } else clearHeight(dialog);
    }
  }
  function clearHeight(dialog) {
    dialog.style.removeProperty('--field-keyboard');
    dialog.style.removeProperty('--field-viewport');
  }
  function release(dialog) {
    dialog.style.removeProperty('--field-pull');
    dialog.removeAttribute('data-field-pulling');
    dialog.removeAttribute('data-field-leaving');
  }
  function reset(dialog) {
    if (drag?.dialog === dialog) finish();
    release(dialog);
    dialog.removeAttribute('data-field-sheet');
    clearHeight(dialog);
  }
  function finish(event) {
    if (!drag || event && event.pointerId !== drag.pointer) return;
    const { dialog, header, pointer, top } = drag;
    drag = null;
    if (header.hasPointerCapture?.(pointer)) header.releasePointerCapture(pointer);
    const distance = event?.type === 'pointerup' ? event.clientY - top : 0;
    if (distance < Math.min(110, Math.max(56, dialog.clientHeight * .18))) return release(dialog);

    // 从松手的位置继续滑出。Esc、即时换页或主题切换会先清除标记，避免误关下一次打开的面板。
    dialog.dataset.fieldLeaving = '';
    function close() {
      if (!dialog.hasAttribute('data-field-leaving')) return;
      release(dialog);
      if (dialog.open) header.querySelector('button.ujn-icon-button')?.click();
    }
    if (!reduced.matches && distance < dialog.clientHeight) {
      dialog.style.setProperty('--field-pull', distance + 'px');
      const motion = dialog.getAnimations?.().find(a => a.animationName === 'ujn-field-dismiss');
      if (motion) {
        motion.finished.then(close, close);
        return;
      }
    }
    close();
  }
  listen(document, 'pointerdown', event => {
    if (!event.isPrimary || event.button || drag || !small.matches || !event.target.closest
        || event.target.closest('button,a,input,select,label')) return;
    const header = event.target.closest('dialog[data-field-sheet] header');
    if (!header?.setPointerCapture) return;
    const dialog = header.closest(dismissible);
    if (!dialog?.open || dialog.hasAttribute('data-field-leaving')) return;
    // Safari 会把连续短拖后的鼠标手势当作选中文字的拖放，不再发送 pointerup。
    if (event.pointerType === 'mouse') event.preventDefault();
    header.setPointerCapture(event.pointerId);
    drag = { dialog, header, pointer: event.pointerId, top: event.clientY };
  });
  listen(document, 'pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (reduced.matches) return;
    drag.dialog.dataset.fieldPulling = '';
    drag.dialog.style.setProperty('--field-pull', Math.max(0, event.clientY - drag.top) + 'px');
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(document, type, finish);
  listen(document, 'focusin', e => { if (e.target.closest?.(panels)) keyboard(); });
  // 原生 close 会异步送达。连续关开时先让旧动画失效，随后按当前窗口重新测量。
  listen(document, 'beforetoggle', e => {
    if (e.newState === 'open' && e.target.matches?.('dialog[data-field-leaving]')) release(e.target);
  });
  listen(document, 'close', e => {
    if (!e.target.matches?.(panels)) return;
    reset(e.target);
    if (e.target.open) keyboard();
  });
  if (viewport) {
    listen(viewport, 'resize', keyboard);
    listen(viewport, 'scroll', keyboard);
  }
  if (small.addEventListener) listen(small, 'change', () => { finish(); keyboard(); });
  keyboard();
  return () => {
    finish();
    document.querySelectorAll(panels).forEach(reset);
  };
}

export function connectField() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = [];
  function listen(target, type, handler) {
    target.addEventListener(type, handler, true);
    listeners.push(() => target.removeEventListener(type, handler, true));
  }
  const stopSlides = animateSelections(listen, reduced);
  const stopSheets = sheets(listen, reduced);
  return () => {
    listeners.forEach(remove => remove());
    stopSlides();
    stopSheets();
  };
}
