import { readFileSync } from 'node:fs';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountTopics, mountDirectory, mountOutline } from '../../ui/src/main.js';
import { release, releaseDetached } from '../../ui/src/runtime.js';
import { filterPoints } from '../../docs/javascripts/campus-index.js';

const get = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
async function fill(selector, value) {
  const input = get(selector);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
  vi.restoreAllMocks();
});

describe('指南和校区分类查找', () => {
  it('同义词、分类、深链接和清空操作共用旧链接，不复制条目', async () => {
    document.body.innerHTML = '<main data-page-section="green-book"><div class="ujn-topics">' +
      '<h2 id="grade">学业管理</h2><ul><li><a href="score/">成绩与绩点</a></li>' +
      '<li><a href="rec/">推免保送</a></li></ul><h2 id="award">奖助与评优</h2>' +
      '<ul><li><a href="award/">荣誉评选与奖金</a></li></ul></div></main>';
    const links = all('a');
    expect(await mountTopics(get('main'))).toBe(true);
    expect(await mountTopics(get('main'))).toBe(false);
    await fill('.topic-bar input', '学业 保研');
    expect(all('li:not([data-service-hidden]) a')).toEqual([links[1]]);
    await fill('.topic-bar input', 'ＧＰＡ');
    expect(all('li:not([data-service-hidden]) a')).toEqual([links[0]]);
    get('select').value = 'award';
    get('select').dispatchEvent(new Event('change'));
    await nextTick();
    expect(get('[data-ujn-open-search]').dataset.query).toBe('ＧＰＡ');
    history.replaceState({}, '', '#grade');
    window.dispatchEvent(new Event('ujn-fragment'));
    await nextTick();
    expect(all('[data-service-hidden]')).toHaveLength(0);
    all('a').forEach((link, index) => expect(link).toBe(links[index]));
  });

  it('地点沿用门牌匹配规则，复原时保留地图及地址', async () => {
    document.body.innerHTML = '<main data-page-section="site-guide"><h1>主校区</h1><p>地址</p>' +
      '<details open><summary>查看地图</summary><img></details><h2 id="teach">教学楼</h2>' +
      '<div class="ujn-place-list"><ul>' + [1, 10, 11].map(n =>
        '<li><a href="teaching-' + n + '/">第' + n + '教学楼</a></li>').join('') + '</ul></div></main>';
    const map = get('img');
    expect(await mountTopics(get('main'), filterPoints)).toBe(true);
    for (const [key, expected] of [['一教', 1], ['J10', 10], ['十一教', 11], ['十教 302', 10]]) {
      await fill('.topic-bar input', key);
      const visible = all('li:not([data-service-hidden]) a');
      expect(visible.map(item => item.textContent)).toEqual(['第' + expected + '教学楼']);
      expect(get('p').hasAttribute('data-service-hidden')).toBe(false);
      expect(get('details').hasAttribute('data-service-hidden')).toBe(true);
    }
    get('.topic-feedback button').click();
    await nextTick();
    expect(all('[data-service-hidden]')).toHaveLength(0);
    expect(get('details[open] img')).toBe(map);
  });
});

describe('通讯录和随身目录', () => {
  it.each([[80, -11, 1], [80, 80, 0], [-600, -691, 0]])(
    '从置顶科室直达后仅修正筛选栏挂载造成的位移（%i → %i）', async (before, after, count) => {
      document.body.innerHTML = '<main class="ujn-page ujn-page--directory" data-page-section="phone-book"><h1>通讯录</h1>' +
        '<h2>教务处</h2><details><summary>展开</summary><table><tbody>' +
        '<tr id="office-123"><td>教学运行科</td><td>0531-82769230</td></tr></tbody></table></details></main>';
      history.replaceState({}, '', '#office-123');
      window.eval(readFileSync('docs/javascripts/directory.js', 'utf8'));
      window.UJNDirectory.sync();
      const row = get('#office-123');
      expect(row.closest('details').open).toBe(true);
      vi.spyOn(row, 'getBoundingClientRect').mockImplementation(() => ({ top: get('.directory-filter') ? after : before }));
      row.scrollIntoView = vi.fn();
      expect(await mountDirectory(get('main'), window.UJNDirectory)).toBe(true);
      expect(row.scrollIntoView).toHaveBeenCalledTimes(count);
    },
  );

  it('分组可点，查询保留原行，跨分组直达时同步 Vue 输入与原生折叠状态', async () => {
    document.body.innerHTML = '<main class="ujn-page ujn-page--directory" data-page-section="phone-book"><h1>通讯录</h1>' +
      ['数学学院','文学院'].map((name,i) => '<h2 id="school-' + i + '">' + name + '<button>收藏</button></h2>' +
        '<details><summary>展开</summary><table><tbody><tr id="office-' + i + '"><td>办公室</td>' +
        '<td>0531-82769' + (230+i) + '</td></tr></tbody></table></details>').join('') + '</main>';
    window.eval(readFileSync('docs/javascripts/directory.js', 'utf8'));
    window.UJNDirectory.sync();
    const records = all('tr');
    expect(await mountDirectory(get('main'), window.UJNDirectory)).toBe(true);
    get('h2 button').click();
    expect(get('details').open).toBe(false);
    get('h2').click();
    expect(get('details').open).toBe(true);
    await fill('.directory-filter input', '文学院');
    expect(get('tr').hidden).toBe(true);
    history.replaceState({}, '', '#office-0');
    window.dispatchEvent(new Event('ujn-fragment'));
    await nextTick();
    expect(get('.directory-filter input').value).toBe('');
    expect(get('tr').hidden).toBe(false);
    expect(get('tr[aria-current=location]')).toBe(records[0]);
    get('.directory-summary button').click();
    expect(all('details[open]')).toHaveLength(2);
    get('.directory-summary button').click();
    expect(all('details[open]')).toHaveLength(0);
    expect(all('tr')).toEqual(records);
  });

  it('不支持弹窗保留静态目录，支持时隐藏未命中的章节，离开页面释放底栏入口', async () => {
    const rows = Array.from({ length: 7 }, (_, i) => i);
    document.body.innerHTML = '<nav class="ujn-dock" data-campus-component="MobileDock"></nav><main>' +
      '<details class="ujn-mobile-toc"><summary>目录</summary><ul>' + rows.map(i =>
        '<li><a href="#t' + i + '">第' + i + '节</a></li>').join('') + '</ul></details>' +
      rows.map(i => '<h2 id="t' + i + '">第' + i + '节</h2>').join('') + '</main>';
    const main = get('main');
    const toc = get('details');
    vi.stubGlobal('CSS', { supports: () => false });
    expect(await mountOutline(main, toc)).toBe(false);
    expect(get('details')).toBe(toc);
    vi.stubGlobal('CSS', { supports: () => true });
    vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }));
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    expect(await mountOutline(main, toc)).toBe(true);
    get('#t3').hidden = true;
    get('[data-open-outline]').click();
    await nextTick();
    expect(all('#page-outline nav a')).toHaveLength(6);
    await fill('#page-outline input', '第２节');
    expect(get('#page-outline nav a').hash).toBe('#t2');
    await fill('#page-outline input', '不存在');
    expect(get('.outline-empty')).not.toBeNull();
    release(get('[data-outline-host]'));
    expect(get('[data-open-outline]')).toBeNull();
    expect(get('details')).toBe(toc);
  });
});
