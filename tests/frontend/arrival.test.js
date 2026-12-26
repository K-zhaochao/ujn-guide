import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '../../docs/javascripts/arrival.js';

const source = readFileSync('docs/campus-life/getting-started.md', 'utf8');
const tasks = [...source.matchAll(/(<span data-arrival="[^"]+"><\/span>)\*\*([^*]+)\*\*/g)];
const get = selector => document.querySelector(selector);

function display() {
  document.body.innerHTML = '<main>' + source.match(/<div class="ujn-arrival"[\s\S]*?<\/div>\s*<progress[\s\S]*?<\/div>/)[0] +
    [...source.matchAll(/<div class="ujn-address"[\s\S]*?<\/div>\s*<\/div>/g)].map(match => match[0]).join('') +
    '<div class="tabbed-set"><input type="radio" name="campus" value="a" checked><input type="radio" name="campus" value="b"></div>' +
    '<ul>' + tasks.map(([, slot, title]) => '<li>' + slot + '<strong>' + title + '</strong><a href="/guide/">说明</a></li>').join('') + '</ul></main>';
  mount(get('main'));
  mount(get('main'));
}

beforeEach(() => { localStorage.clear(); display(); });
afterEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
  history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('开学清单', () => {
  it('勾选与链接独立，两校区共享开学第一周，回访保留选择', () => {
    expect(document.querySelectorAll('input[type=checkbox]')).toHaveLength(12);
    expect(document.querySelectorAll('li a')).toHaveLength(12);
    expect(get('progress').max).toBe(8);
    get('li label strong').click();
    get('#arrival-shared-card').click();
    expect(get('progress').value).toBe(2);
    get('[value=b]').click();
    expect(get('progress').value).toBe(1);
    expect(get('[role=status]').textContent).toContain('舜耕校区');
    get('#arrival-shungeng-food').click();
    display();
    expect(get('[value=b]').checked).toBe(true);
    expect(get('#arrival-shungeng-food').checked).toBe(true);
    expect(get('progress').value).toBe(2);
    expect(get('li a').closest('label')).toBeNull();
  });
  it('只有确认后重置，保留另一校区的到校进度', () => {
    expect(get('[data-reset-progress]').disabled).toBe(true);
    get('#arrival-main-dorm').click();
    get('[value=b]').click();
    get('#arrival-shungeng-food').click();
    get('#arrival-shared-card').click();
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    get('[data-reset-progress]').click();
    expect(get('progress').value).toBe(2);
    get('[data-reset-progress]').click();
    expect(get('progress').value).toBe(0);
    get('[value=a]').click();
    expect(get('progress').value).toBe(1);
    expect(get('#arrival-main-dorm').checked).toBe(true);
  });

  it('分享的校区地址优先于本机选择，手动切换后分享链接与新选择一致', () => {
    get('[value=b]').click();
    history.replaceState({}, '', '/#arrival-main');
    display();
    expect(get('[value=a]').checked).toBe(true);
    history.replaceState({}, '', '/');
    display();
    expect(get('[value=b]').checked).toBe(true);
    history.replaceState({}, '', '/#arrival-main');
    window.dispatchEvent(new Event('ujn-fragment'));
    expect(get('[value=a]').checked).toBe(true);
    get('[value=b]').click();
    expect(location.hash).toBe('#arrival-shungeng');
  });

  it('复制时带上校区名，剪贴板不可用时仍可选中文字', async () => {
    const write = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('disabled'));
    vi.stubGlobal('navigator', { clipboard: { writeText: write } });
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
    get('#arrival-main button').click();
    expect(write).toHaveBeenCalledWith('济南大学主校区 山东省济南市南辛庄西路336号');
    get('#arrival-shungeng button').click();
    await vi.waitFor(() => expect(prompt).toHaveBeenCalledWith('复制舜耕校区地址', '济南大学舜耕校区 山东省济南市舜耕路13号'));
  });
});
