// 没有 ::picker(select) 的浏览器用顶层 popover 避免被工具卡片或设置对话框裁切。
// 原 select 仍持有值，筛选、导入、重置和表单提交共用它。
const refresh = new WeakMap();
let serial = 0;

function createPicker(select) {
  const id = 'ujn-select-' + ++serial;
  const label = select.labels?.[0];
  const copy = label?.cloneNode(true);
  copy?.querySelector('select')?.remove();
  const name = select.getAttribute('aria-label') || copy?.textContent.trim() || select.title;
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = id;
  trigger.className = 'ujn-select-trigger';
  trigger.setAttribute('role', 'combobox');
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-label', name);
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', id + '-menu');
  trigger.style.anchorName = '--' + id;
  const value = document.createElement('span');
  trigger.append(value);

  const menu = document.createElement('div');
  menu.id = id + '-menu';
  menu.className = 'ujn-select-menu';
  menu.popover = 'auto';
  menu.style.positionAnchor = '--' + id;
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-label', name);
  trigger.popoverTargetElement = menu;

  let active;
  function sync() {
    value.textContent = select.options[select.selectedIndex]?.label || '';
    trigger.disabled = select.disabled;
  }
  function highlight(index) {
    menu.children[active]?.classList.remove('is-highlighted');
    active = index;
    const item = menu.children[active];
    if (!item) return;
    item.classList.add('is-highlighted');
    trigger.setAttribute('aria-activedescendant', item.id);
    if (menu.matches(':popover-open')) item.scrollIntoView({ block: 'nearest' });
  }
  function choose(index) {
    if (!select.options[index] || select.options[index].disabled) return;
    if (menu.matches(':popover-open')) menu.hidePopover();
    trigger.focus({ preventScroll: true });
    if (select.selectedIndex === index) return;
    select.selectedIndex = index;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  menu.addEventListener('beforetoggle', event => {
    const open = event.newState === 'open';
    trigger.setAttribute('aria-expanded', String(open));
    trigger.removeAttribute('aria-activedescendant');
    if (!open) return;
    menu.replaceChildren(...Array.from(select.options, (option, index) => {
      const item = document.createElement('div');
      item.id = id + '-' + index;
      item.textContent = option.label;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(option.selected));
      if (option.disabled) item.setAttribute('aria-disabled', 'true');
      item.addEventListener('click', () => choose(index));
      return item;
    }));
    highlight(select.selectedIndex);
  });
  // beforetoggle 时弹层还没有布局，打开后再将当前选项滚动到可见区域。
  menu.addEventListener('toggle', event => {
    if (event.newState === 'open') highlight(active);
  });
  menu.addEventListener('mousedown', event => event.preventDefault());
  // 嵌在 label 中时，Firefox 会在选项点击后再次激活关联的按钮，把刚关闭的菜单重新打开。
  menu.addEventListener('click', event => event.preventDefault());
  trigger.addEventListener('keydown', event => {
    const key = event.key;
    const open = menu.matches(':popover-open');
    if (key === 'Tab') { if (open) menu.hidePopover(); return; }
    if (event.isComposing || event.metaKey || event.ctrlKey) return;
    if (open && ['Enter', ' ', 'Escape'].includes(key)) {
      if (key === 'Escape') menu.hidePopover();
      else choose(active);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      if (!open) menu.showPopover();
      const step = key === 'ArrowUp' || key === 'End' ? -1 : 1;
      let index = open ? active + step : Math.max(0, active);
      if (key === 'Home') index = 0;
      if (key === 'End') index = select.length - 1;
      while (select.options[index]?.disabled) index += step;
      if (select.options[index]) highlight(index);
    } else if (key.length === 1 && key !== ' ' && !event.altKey) {
      // 从当前项之后查找，连续按同一字母可在同首字母的服务商间切换。
      const start = open ? active : select.selectedIndex;
      for (let offset = 1; offset <= select.length; offset++) {
        const index = (start + offset) % select.length;
        const option = select.options[index];
        if (!option.disabled && option.label.toLowerCase().startsWith(key.toLowerCase())) {
          if (open) highlight(index);
          else choose(index);
          break;
        }
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  select.addEventListener('input', sync);
  select.addEventListener('change', sync);
  select.form?.addEventListener('reset', () => queueMicrotask(sync));
  select.after(trigger, menu);
  if (label) label.htmlFor = id;
  select.hidden = true;
  return sync;
}

export function mount(root) {
  if (!root.isConnected) return;
  for (const select of root.querySelectorAll('select:not([multiple], [size])')) {
    if (!refresh.has(select)) {
      if (select.hidden || select.querySelector('optgroup')) continue;
      refresh.set(select, createPicker(select));
    }
    refresh.get(select)();
  }
}
