import { describe, expect, it } from 'vitest';
import { validPackage, entryOf } from '../../docs/javascripts/offline-pack.js';

const site = 'https://example.org/ujn-guide/';
const info = { format: 1, version: 'b'.repeat(64), pages: 3, files: 5, download: 20, size: 60 };
const encode = (url, value = '指南正文') => JSON.stringify([url, 'text/html; charset=utf-8', value]);

describe('离线包校验', () => {
  it('检查版本与文件数，保留解压后的文字和二进制资源', () => {
    expect(validPackage(info)).toBe(true);
    for (const altered of [{ files: 1 }, { version: '123' }, { size: NaN }, { pages: null }, { format: 2 }]) {
      expect(validPackage({ ...info, ...altered })).toBe(false);
    }
    const seen = new Set();
    expect(entryOf(encode(''), site, seen)).toEqual({ url: site, body: '指南正文', mime: 'text/html; charset=utf-8' });
    const file = entryOf(JSON.stringify(['assets/font.woff2', 'font/woff2', 'AP8Q']), site, seen);
    expect([...file.body]).toEqual([0, 255, 16]);
    expect(seen.size).toBe(2);
    expect(() => entryOf(encode(''), site, seen)).toThrow();
  });

  it('拒绝离开本站、越出部署目录或含用户查询的条目', () => {
    for (const path of ['../', '/ujn-guide/', '//example.org/', 'data:text/html,xxx',
      'https://example.org/', '?q=私密', 'index.html#title', 'a/../../index.html', 'a/%2e%2e/index.html']) {
      expect(() => entryOf(encode(path), site, new Set())).toThrow();
    }
  });
});
