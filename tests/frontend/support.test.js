import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '../../docs/javascripts/support.js';
import { shortcuts } from '../../docs/javascripts/campus-index.js';

const markup = readFileSync('docs/tools/support.md', 'utf8');
const get = selector => document.querySelector(selector);
const place = '[data-draft-place]';
const description = '[data-draft-description]';
const preview = '[data-draft-preview]';
const copy = '[data-draft-copy]';
const status = '[data-draft-status]';

function fill(selector, text) {
  const input = get(selector);
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
function start(hash = '') {
  history.replaceState({}, '', '/tools/support/' + hash);
  document.body.innerHTML = markup;
  const root = get('[data-ujn-support]');
  mount(root);
  return root;
}
function choose(name) {
  get('.support-nav [href="#' + name + '"]').click();
}
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn());
  vi.stubGlobal('navigator', { onLine: true, clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
});
afterEach(() => {
  document.body.replaceChildren();
  history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('报修与上网', () => {
  it('直达校园网或校外资源，只在本页切换，遇到未知片段仍显示常用热线', () => {
    const root = start('#network');
    mount(root);
    expect(root.querySelectorAll('input[name="support-category"]')).toHaveLength(4);
    expect(get('.support-panel:not([hidden])').id).toBe('network');
    expect(get('[aria-current=location]').hash).toBe('#network');
    choose('remote');
    expect(location.hash).toBe('#remote');
    expect(get('[data-composer]').hidden).toBe(true);
    history.replaceState({}, '', '#unexpected');
    window.dispatchEvent(new Event('ujn-fragment'));
    expect(get('.support-panel:not([hidden])').id).toBe('repair');
    expect(get('[data-composer]').hidden).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('按新生偏好预选校区，两个问题的说明互不覆盖，不修改长期偏好', () => {
    localStorage.setItem('ujn:/:arrival-campus-v1', '["shungeng"]');
    const previousData = JSON.stringify(localStorage);
    start();
    expect(get('[name=support-campus]:checked').value).toBe('shungeng');
    get('[name=support-campus][value=main]').click();
    get('[name=support-category][value="1"]').click();
    fill(place, '模拟楼 1 层');
    fill(description, '走廊灯不亮。');
    const note = '【设施报修】用电照明\n主校区 · 模拟楼 1 层\n走廊灯不亮。';
    expect(get(preview).value).toBe(note);
    choose('network');
    expect(get(place).value).toBe('');
    expect(get('[data-service-campus].current').dataset.serviceCampus).toBe('shungeng');
    fill(place, '某教学楼');
    fill(description, '<img> 登录失败');
    expect(get(preview).value).toContain('舜耕校区 · 某教学楼\n<img> 登录失败');
    expect(get('img')).toBeNull();
    choose('repair');
    expect(get(preview).value).toBe(note);
    get('[data-draft-clear]').click();
    expect(get(preview).value).toBe('');
    choose('network');
    expect(get(place).value).toBe('某教学楼');
    expect(location.href).not.toMatch(/模拟|%E6|img/);
    expect(JSON.stringify(localStorage)).toBe(previousData);
    expect(sessionStorage.length).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    start('#network');
    expect(get(preview).value).toBe('');
  });
  it('只有手动点击并写明位置和现象后才复制，不发出工单', async () => {
    start();
    get(copy).click();
    expect(document.activeElement).toBe(get(place));
    expect(get(place).getAttribute('aria-invalid')).toBe('true');
    fill(place, '  模拟楼  ');
    get(copy).click();
    expect(document.activeElement).toBe(get(description));
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    fill(description, '水龙头漏水');
    get(copy).click();
    await vi.waitFor(() => expect(get(status).textContent).toContain('尚未提交'));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('【设施报修】给排水\n主校区 · 模拟楼\n水龙头漏水');
    expect(get('form')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('剪贴板不可用时选中说明，离线提示不遮住电话', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    start('#network');
    expect(get('[data-support-offline]').hidden).toBe(false);
    expect(get('#network [href^="tel:"]').href).toBe('tel:053182765718');
    fill(place, '试验楼');
    fill(description, '没有信号');
    get(copy).click();
    await vi.waitFor(() => expect(get(status).textContent).toContain('手动复制'));
    expect(get(preview).selectionStart).toBe(0);
    expect(get(preview).selectionEnd).toBe(get(preview).value.length);
    navigator.onLine = true;
    window.dispatchEvent(new Event('online'));
    expect(get('[data-support-offline]').hidden).toBe(true);
  });
  it('编辑期间返回的旧结果不会误报复制了新内容', async () => {
    const result = Promise.withResolvers();
    navigator.clipboard.writeText.mockReturnValueOnce(result.promise);
    start();
    fill(place, '模拟地点');
    fill(description, '旧说明');
    get(copy).click();
    fill(description, '补充现象');
    result.resolve();
    await result.promise;
    expect(get(status).textContent).toBe('');
    expect(get(copy).disabled).toBe(false);
  });
  it('保留 VPN 和 CARSI 官网直达，网络报修可以选择两个含义', async () => {
    for (const [term, expected] of [['宿舍报修', '#repair'], ['校园网', '#network'], ['Wi-Fi', '#network'],
      ['舜耕校区断网', '#network'], ['WebVPN', '#remote'], ['校外访问指南', '#remote']]) {
      const [link] = await shortcuts(term);
      expect(new URL(link.url).hash).toBe(expected);
      expect(link.area).toBe('生活');
      expect(link.url).toContain('/tools/support/');
    }
    expect((await shortcuts('网络报修')).map(item => new URL(item.url).hash)).toEqual(['#repair', '#network']);
    for (const term of ['VPN', 'CARSI']) expect((await shortcuts(term))[0].external).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
});
