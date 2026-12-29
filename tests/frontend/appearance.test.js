import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mountShell } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';
import { appearance, mapArtwork } from '../../ui/src/appearance.js';
import { appearanceFields, defaults, validAppearance } from '../../docs/javascripts/appearance.js';
import { records } from '../../docs/javascripts/personal.js?v=20261226-1';

const get = selector => document.querySelector(selector);
const html = document.documentElement;
const scheme = () => document.body.dataset.mdColorScheme;
const click = async selector => { get(selector).click(); await nextTick(); };
const key = 'ujn:/:appearance-v1';
let dark;
function mount() {
  const page = get('.ujn-page');
  mountShell(page, { bindPage() {} }, { records });
}
beforeEach(() => {
  dark = new EventTarget();
  dark.matches = false;
  vi.stubGlobal('matchMedia', () => dark);
  vi.stubGlobal('UJN_SITE_ROOT', '/ujn-guide/');
  document.body.innerHTML = '<header class="md-header"><div data-settings-host></div>' +
    '<form class="md-header__option"><input type="radio" name="mode" data-md-color-scheme="default">' +
    '<input type="radio" name="mode" data-md-color-scheme="slate"></form></header>' +
    '<article class="ujn-page"><div data-ujn-backup></div></article>';
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  localStorage.clear();
  appearance.value = { ...defaults };
  delete html.dataset.ujnTheme;
  delete html.dataset.ujnPreviousMode;
  delete document.body.dataset.mdColorScheme;
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('校园通主题与设置', () => {
  it('保留原来的明暗选择，所有入口只创建一次，设置链接兼容项目子路径', async () => {
    html.dataset.ujnPreviousMode = 'dark';
    mount();
    mount();
    expect(html.dataset.ujnTheme).toBe('endfield');
    expect(scheme()).toBe('slate');
    expect(document.querySelectorAll('#ujn-settings')).toHaveLength(1);
    expect(document.querySelectorAll('[data-theme-pick]')).toHaveLength(5);
    await click('[data-open-settings]');
    expect(get('#ujn-settings').open).toBe(true);
    expect([...document.querySelectorAll('.settings-link')].map(link => link.pathname))
      .toEqual(['/ujn-guide/tools/offline/', '/ujn-guide/tools/backup/']);
    get('#ujn-settings header button').click();
    expect(get('#ujn-settings').open).toBe(false);
  });
  it.each(['agenda', 'journal', 'sign', 'clock', 'endfield'])('已有的 %s 外观优先于默认主题', async id => {
    const saved = { theme: id, clockMode: 'light', mode: 'dark' };
    expect(validAppearance(saved)).toBe(true);
    localStorage.setItem(key, JSON.stringify([saved]));
    mount();
    await nextTick();
    expect(html.dataset.ujnTheme).toBe(id);
    expect(scheme()).toBe(id === 'clock' ? 'default' : 'slate');
    expect(get('[data-theme-pick="' + id + '"]').getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem(key))).toEqual([saved]);
  });
  it('夜间地图跟随实际明暗切换，保留子目录和同一份校区图', async () => {
    mount();
    const src = '/ujn-guide/assets/images/map-shungeng.svg';
    expect(mapArtwork(src)).toBe(src);
    dark.matches = true;
    dark.dispatchEvent(new Event('change'));
    const night = new URL(mapArtwork(src), document.baseURI);
    expect(night.pathname).toBe(src);
    expect(night.hash).toBe('#night');
    expect(night.searchParams.has('v')).toBe(true);
    await click('[data-color-pick=light]');
    expect(mapArtwork(src)).toBe(src);
    await click('[data-theme-pick=clock]');
    expect(mapArtwork(src)).toBe(night.pathname + night.search + night.hash);
  });
  it('跟随系统时响应环境，时钟的独立明暗切换不影响其余主题', async () => {
    mount();
    const notify = vi.fn();
    get('[data-ujn-backup]').addEventListener('recordschange', notify);
    expect(scheme()).toBe('default');
    dark.matches = true;
    dark.dispatchEvent(new Event('change'));
    expect(scheme()).toBe('slate');
    await click('[data-color-pick=light]');
    await click('[data-theme-pick=sign]');
    expect(scheme()).toBe('default');
    await click('[data-theme-pick=clock]');
    expect(scheme()).toBe('slate');
    await click('[data-color-pick=system]');
    await click('[data-theme-pick=agenda]');
    expect(scheme()).toBe('default');
    expect(JSON.parse(localStorage.getItem(key))).toEqual([{ theme: 'agenda', mode: 'light', clockMode: 'system' }]);
    expect(notify).toHaveBeenCalledTimes(5);
  });
  it('跨标签同步、恢复与删除偏好不接收未知主题和任意属性', async () => {
    const unknown = { ...defaults, theme: 'custom' };
    expect(validAppearance(unknown)).toBe(false);
    expect(validAppearance({ ...defaults, mode: '__proto__' })).toBe(false);
    expect(appearanceFields({ ...defaults, url: 'invalid' })).toEqual(defaults);
    localStorage.setItem(key, JSON.stringify([unknown]));
    mount();
    expect(html.dataset.ujnTheme).toBe('endfield');
    localStorage.setItem(key, JSON.stringify([{ ...defaults, theme: 'clock' }]));
    window.dispatchEvent(new StorageEvent('storage', { key }));
    expect(html.dataset.ujnTheme).toBe('clock');
    localStorage.setItem(key, JSON.stringify([{ ...defaults, theme: 'agenda' }]));
    document.dispatchEvent(new Event('ujn-restored'));
    expect(html.dataset.ujnTheme).toBe('agenda');
    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage'));
    expect(html.dataset.ujnTheme).toBe('endfield');
  });
  it('浏览器禁止保存时仍可在本标签页切换，并提示用户', async () => {
    mount();
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('restricted'); });
    await click('[data-theme-pick=sign]');
    expect(html.dataset.ujnTheme).toBe('sign');
    expect(get('.campus-settings [role=status]').textContent).toContain('本标签页');
    blocked.mockRestore();
    await click('[data-theme-pick=journal]');
    expect(get('.campus-settings [role=status]')).toBeNull();
  });
});
