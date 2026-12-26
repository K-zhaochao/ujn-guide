import { readFileSync, existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaults, entries, mount, selection } from '../../docs/javascripts/quick-access.js';

const home = readFileSync('docs/index.md', 'utf8');
const tools = readFileSync('docs/tools/index.md', 'utf8');
const sprite = readFileSync('docs/assets/images/shortcuts.svg', 'utf8');
const storage = 'ujn:/:quick-v1';
const get = selector => document.querySelector(selector);
const grid = () => [...document.querySelectorAll('.ujn-home-quick a')];
const keys = () => grid().map(link => link.dataset.quick);
const open = () => get('[data-quick-edit]').click();
function show(page) {
  document.body.innerHTML = page;
  mount(document.body);
  mount(document.body);
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  localStorage.clear();
});
afterEach(() => {
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.replaceChildren();
});

describe('首页入口设置', () => {
  it('默认布局无需脚本，图标和目标都存在，外部服务仅允许校方固定地址', () => {
    document.body.innerHTML = home;
    expect(keys()).toEqual([...defaults, 'all']);
    expect(grid().at(-1).getAttribute('href')).toBe('tools/');
    for (const link of grid().slice(0, 7)) {
      const [name, href] = entries.get(link.dataset.quick);
      expect(link.getAttribute('href')).toBe(href);
      expect(link.textContent.trim()).toBe(name);
    }
    const image = new DOMParser().parseFromString(sprite, 'image/svg+xml');
    expect(image.querySelector('parsererror')).toBeNull();
    const symbols = [...image.querySelectorAll('symbol')].map(symbol => symbol.id);
    expect(symbols.sort()).toEqual([...entries.keys(), 'all'].sort());
    for (const shape of image.querySelectorAll('[fill^="url("]')) {
      const fill = shape.getAttribute('fill');
      expect(fill).toMatch(/^url\(#[\w-]+\) #[\da-f]{6}$/i);
      expect(image.querySelector(fill.split(/[()]/)[1])?.tagName).toBe('linearGradient');
    }
    for (const [name, href] of entries.values()) {
      expect(name.length).toBeLessThanOrEqual(4);
      if (href.startsWith('https://')) {
        expect(tools).toContain('(' + href + ')');
        expect(new URL(href).hostname.endsWith('.ujn.edu.cn')).toBe(true);
      } else {
        const path = 'docs/' + href.split('#')[0];
        expect(existsSync(path + 'index.md') || existsSync(path.slice(0, -1) + '.md'), path).toBe(true);
      }
    }
  });
  it('替换、移动和恢复默认均需保存，最后一格固定，取消不修改已存选择', () => {
    show(tools);
    open();
    expect(document.querySelectorAll('.quick-editor')).toHaveLength(1);
    expect(get('.quick-preview button:last-child').disabled).toBe(true);
    expect(get('[data-before]').disabled).toBe(true);
    get('.quick-library [data-quick=seat]').click();
    get('[data-after]').click();
    expect(get('.quick-preview button:nth-child(2)').dataset.quick).toBe('seat');
    expect(selection()).toEqual(defaults);
    get('[data-apply]').click();
    expect(selection().slice(0, 2)).toEqual(['calculator', 'seat']);
    expect(localStorage.getItem(storage)).not.toContain('https');
    show(home);
    expect(keys().at(-1)).toBe('all');
    const external = grid()[1];
    expect(external.href).toBe('https://seat.ujn.edu.cn/');
    expect(external.target).toBe('_blank');
    expect(external.rel).toBe('noopener noreferrer');
    expect(external.getAttribute('aria-label')).toContain('新标签页');
    open();
    get('[data-defaults]').click();
    get('[data-close]').click();
    expect(selection()[1]).toBe('seat');
    open();
    get('[data-defaults]').click();
    get('[data-apply]').click();
    expect(keys()).toEqual([...defaults, 'all']);
    expect(localStorage.getItem(storage)).toBeNull();
    expect(grid()[1].hasAttribute('target')).toBe(false);
    expect(grid()[1].querySelector('.quick-external')).toBeNull();
  });
  it('只接受目录中的入口，去重、补足、响应其他标签页更新并防止误覆盖', () => {
    localStorage.setItem(storage, JSON.stringify(['map', 'all', 'map', null, '__proto__', 'https://example.test', 'plan']));
    show(home);
    expect(keys()).toEqual(['map', 'plan', ...defaults.slice(0, 5), 'all']);
    open();
    get('.quick-library [data-quick=offline]').click();
    localStorage.removeItem(storage);
    window.dispatchEvent(new StorageEvent('storage', { key: storage }));
    expect(keys()).toEqual([...defaults, 'all']);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    get('[data-apply]').click();
    expect(confirm).toHaveBeenCalledOnce();
    expect(get('.quick-editor').open).toBe(true);
    expect(selection()).toEqual(defaults);
  });
});
