import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';

// 生成目录、标题去重和工具页排除在 tests/test_campus_navigation.py 中覆盖。
const source = readFileSync('docs/javascripts/navigation.js', 'utf8');
window.eval(source);
afterEach(() => document.body.replaceChildren());

describe('窄屏本页目录', () => {
  it('点击章节即折叠，保留链接的原生跳转行为', () => {
    for (const title of ['第一篇', '即时导航后']) {
      document.body.innerHTML = '<details class="ujn-mobile-toc" open><summary>目录</summary>' +
        '<ul><li><a href="#part"><strong>' + title + '</strong></a></li></ul></details><h2 id="part"></h2>';
      const jump = new MouseEvent('click', { bubbles: true, cancelable: true });
      document.querySelector('strong').dispatchEvent(jump);
      expect(document.querySelector('details').open).toBe(false);
      expect(jump.defaultPrevented).toBe(false);
    }
  });

  it('窗口缩放、点击正文其他链接或普通折叠块不收起目录', () => {
    document.body.innerHTML = '<details class="ujn-mobile-toc" open><summary>目录</summary></details>' +
      '<details open><a href="#part">详情</a></details><a href="#part">正文</a>';
    window.dispatchEvent(new Event('resize'));
    document.querySelectorAll('a').forEach(link => link.click());
    expect(document.querySelectorAll('details[open]')).toHaveLength(2);
  });
});
