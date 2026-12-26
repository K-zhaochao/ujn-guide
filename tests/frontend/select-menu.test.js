import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '../../docs/javascripts/select-menu.js';

// jsdom 不绘制顶层弹窗。只模拟原生的开关事件，选项、焦点和键盘都走组件本身。
function emulatePopover(menu) {
  let open = false;
  const matches = menu.matches.bind(menu);
  menu.matches = selector => selector === ':popover-open' ? open : matches(selector);
  function toggle(next) {
    if (open === next) return;
    const newState = next ? 'open' : 'closed';
    menu.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState }));
    open = next;
    menu.dispatchEvent(Object.assign(new Event('toggle'), { newState }));
  }
  menu.showPopover = () => toggle(true);
  menu.hidePopover = () => toggle(false);
}

let select, trigger, menu;
const press = key => trigger.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const active = () => document.getElementById(trigger.getAttribute('aria-activedescendant'));

beforeEach(() => {
  document.body.innerHTML = `<form>
    <label for="vendor">选择服务商</label>
    <select id="vendor" name="vendor">
      <option value="first">DeepSeek</option><option disabled>不可用</option>
      <option value="second">OpenAI</option><option value="third">OpenRouter</option>
    </select>
  </form>`;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  mount(document.body);
  select = document.querySelector('select');
  trigger = document.querySelector('[role=combobox]');
  menu = document.querySelector('[role=listbox]');
  emulatePopover(menu);
});

afterEach(() => {
  document.body.replaceChildren();
  delete HTMLElement.prototype.scrollIntoView;
});

describe('下拉框兼容弹层', () => {
  it('标签内的下拉框仅朗读标签名，点击选项不会再次触发按钮', () => {
    const label = document.createElement('label');
    label.innerHTML = '范围<select><option>全部</option><option>考试</option></select>';
    document.body.append(label);
    mount(label);
    const nested = label.querySelector('[role=listbox]');
    emulatePopover(nested);
    const button = label.control;
    expect(button.getAttribute('aria-label')).toBe('范围');
    nested.showPopover();
    const reopen = vi.fn();
    button.addEventListener('click', reopen);
    nested.lastElementChild.click();
    expect(reopen).not.toHaveBeenCalled();
    expect(button.textContent).toBe('考试');
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('初次展开就报告选中项，方向键跳过禁用项，Esc 和 Tab 都能取消预选', () => {
    expect(trigger.getAttribute('aria-label')).toBe('选择服务商');
    expect(document.querySelector('label').control).toBe(trigger);
    expect(trigger.getAttribute('aria-controls')).toBe(menu.id);
    menu.showPopover();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(active().getAttribute('aria-selected')).toBe('true');
    expect(active().textContent).toBe('DeepSeek');
    press('ArrowDown');
    expect(active().textContent).toBe('OpenAI');
    expect(press('Escape')).toBe(false);
    expect(select.value).toBe('first');
    expect(trigger.hasAttribute('aria-activedescendant')).toBe(false);
    press('End');
    expect(active().textContent).toBe('OpenRouter');
    expect(press('Tab')).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(select.value).toBe('first');
  });

  it('选中后只触发一次 input 和 change，回到控件并可重置、导入、重新挂载', async () => {
    const events = [];
    for (const type of ['input', 'change']) select.form.addEventListener(type, event => events.push(event.type));
    press('Home');
    press('ArrowDown');
    press('Enter');
    expect(document.activeElement).toBe(trigger);
    expect(trigger.textContent).toBe('OpenAI');
    expect(new FormData(select.form).get('vendor')).toBe('second');
    expect(events).toEqual(['input', 'change']);
    menu.showPopover();
    active().click();
    expect(events).toHaveLength(2);
    select.form.reset();
    await Promise.resolve();
    expect(trigger.textContent).toBe('DeepSeek');
    select.value = 'third';
    mount(select.form);
    expect(trigger.textContent).toBe('OpenRouter');
    expect(document.querySelectorAll('[role=combobox]')).toHaveLength(1);
    expect(document.querySelectorAll('[role=listbox]')).toHaveLength(1);
  });

  it('按首字母定位，动态分类按纯文本渲染，鼠标点击禁用项不改变值', () => {
    press('o');
    expect(select.value).toBe('second');
    select.add(new Option('<img src=x>', 'safe'));
    menu.showPopover();
    press('o');
    expect(active().textContent).toBe('OpenRouter');
    menu.children[1].click();
    expect(select.value).toBe('second');
    expect(menu.querySelector('img')).toBeNull();
    menu.lastElementChild.click();
    expect(trigger.textContent).toBe('<img src=x>');
    expect(trigger.querySelector('img')).toBeNull();
    expect(select.value).toBe('safe');
  });

  it('不改动已隐藏、分组、多选和离开页面的原生控件', () => {
    const root = document.createElement('div');
    root.innerHTML = '<select hidden></select><select multiple></select><select><optgroup></optgroup></select>';
    document.body.append(root);
    mount(root);
    expect(root.querySelector('button')).toBeNull();
    root.remove();
    root.innerHTML = '<select aria-label="已离开"></select>';
    mount(root);
    expect(root.querySelector('select').hidden).toBe(false);
  });
});
