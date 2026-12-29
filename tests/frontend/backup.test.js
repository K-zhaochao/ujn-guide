import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyRestore, exportRecords, localRecords, mount, previewRestore, readBackup } from '../../docs/javascripts/backup.js';
import { backup } from '../../docs/javascripts/schedule-transfer.js?v=20261229-3';

const key = name => 'ujn:/:' + name + '-v1';
const sample = {
  id: 'experiment', title: '实验', kind: 'course', place: '一教', start: '10:15', end: '12:00',
  repeat: 'all', term: '2026-09-07', weeks: 20, weekday: 3, first: 1, last: 16, skip: [2, 7],
};
const data = {
  timetable: [sample],
  bookmarks: [{ path: 'site-guide/map/#main-t1', title: '第一教学楼 · 校区地图' }],
  phones: [JSON.stringify(['教务处', '教务办公室'])],
  arrival: ['shared-card', 'main-food'], campus: ['main'],
  home: ['map', 'phone', 'places', 'calculator', 'calendar', 'card', 'plan'],
};
const fields = Object.keys(data);
const pack = contents => JSON.stringify({ format: 'ujn-personal', version: 1, data: contents });
const write = (name, values) => localStorage.setItem(key(name), JSON.stringify(values));
const get = selector => document.querySelector(selector);

beforeEach(() => {
  history.replaceState({}, '', '/tools/backup/');
  localStorage.clear();
});
afterEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
  history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

describe('选择性备份', () => {
  it('迁移六类记录，备份只包含已知字段，排除密钥、浏览器设置和额外属性', () => {
    localStorage.setItem('ujn-ai-settings', 'private-key');
    sessionStorage.setItem('ujn-ai-settings', 'private-key');
    localStorage.setItem('another-app', 'private-key');
    const incoming = readBackup(pack({ ...data, key: 'private-key',
      timetable: [{ ...sample, personal: 'private-key' }],
      bookmarks: [{ ...data.bookmarks[0], extra: 'private-key' }],
    }));
    expect(incoming).toEqual(data);
    expect(applyRestore(previewRestore(incoming), fields)).toBe(6);
    expect(localRecords()).toEqual({ ...data, appearance: [] });
    const json = exportRecords([...fields, 'key']);
    expect(json).not.toContain('private-key');
    expect(readBackup(json)).toEqual(data);
    expect(readBackup(exportRecords(['home', 'campus']))).toEqual({ home: data.home, campus: data.campus });
    expect(localStorage.getItem('another-app')).toBe('private-key');
    expect(sessionStorage.getItem('ujn-ai-settings')).toBe('private-key');
    expect(() => exportRecords([])).toThrow(/至少/);
    sessionStorage.clear();
  });

  it('主题可选迁移，只保留内置主题和明暗选项，旧版备份不会改动当前主题', () => {
    const appearance = [{ theme: 'sign', mode: 'light', clockMode: 'dark' }];
    const imported = readBackup(pack({ appearance: [{ ...appearance[0], extra: 'omit' }] }));
    expect(imported).toEqual({ appearance });
    expect(applyRestore(previewRestore(imported), ['appearance'])).toBe(1);
    expect(readBackup(exportRecords(['appearance']))).toEqual({ appearance });
    expect(() => readBackup(pack({ appearance: [{ ...appearance[0], theme: 'url()' }] }))).toThrow();
    expect(() => readBackup(pack({ appearance: [{ ...appearance[0], mode: '__proto__' }] }))).toThrow();
    applyRestore(previewRestore(data), ['bookmarks']);
    expect(localRecords().appearance).toEqual(appearance);
  });

  it('恢复兼容单独的课表备份，重复导入不写入，取消的项目没有变化', () => {
    const one = readBackup(backup([sample]));
    expect(one).toEqual({ timetable: [sample] });
    const preview = previewRestore(data);
    expect(localRecords().timetable).toEqual([]);
    expect(applyRestore(preview, ['timetable', 'campus'])).toBe(2);
    expect(localRecords()).toMatchObject({ timetable: [sample], campus: ['main'], bookmarks: [], home: [] });
    const second = previewRestore(one);
    expect(second.rows[0].count).toBe(0);
    expect(() => applyRestore(second, ['timetable'])).toThrow(/先选择/);
  });

  it('保留同路径收藏和同 ID 课程的本机更新，冲突与偏好变更默认不勾选', () => {
    const revised = { ...sample, title: '本机新版实验' };
    const bookmark = { ...data.bookmarks[0], title: '手动命名' };
    write('timetable', [revised]);
    write('saved', [bookmark]);
    write('arrival-campus', ['shungeng']);
    write('quick', [...data.home].reverse());
    write('arrival', ['main-food', 'shungeng-food']);
    const preview = previewRestore({ ...data, timetable: [sample, { ...sample, id: 'other', title: '另一门课' }] });
    const find = key => preview.rows.find(row => row.key === key);
    expect(find('timetable')).toMatchObject({ count: 1, choose: false });
    expect(find('timetable').conflicts[0]).toContain('本机新版实验');
    expect(find('bookmarks')).toMatchObject({ count: 0, choose: false });
    expect(find('campus').choose || find('home').choose).toBe(false);
    expect(find('arrival').count).toBe(1);
    expect(applyRestore(preview, ['bookmarks', 'arrival', 'home'])).toBe(2);
    expect(localRecords()).toMatchObject({
      timetable: [revised], bookmarks: [bookmark], home: data.home, campus: ['shungeng'],
      arrival: ['main-food', 'shungeng-food', 'shared-card'],
    });
  });

  it('拒绝损坏数据、伪造外链、未定义选项和重复组，不信任文件中的网址', () => {
    const invalid = [
      'no', '[]', '{}', '{"format":"ujn-personal","version":2}', pack({}),
      pack({ bookmarks: [{ path: 'https://example.org/', title: '伪造链接' }] }),
      pack({ bookmarks: [{ path: '../secret/', title: '链接' }] }),
      pack({ bookmarks: [{ path: 'green-book/?q=secret', title: '链接' }] }),
      pack({ bookmarks: [{ path: 'tools/', title: '第一行\n第二行' }] }),
      pack({ timetable: [{ ...sample, skip: [21] }] }), pack({ phones: ['test'] }),
      pack({ phones: [JSON.stringify({ data: true })] }), pack({ arrival: ['main-unknown'] }),
      pack({ campus: ['shungeng', 'main'] }), pack({ campus: ['unrelated'] }),
      pack({ home: ['https://external.example.org/'] }), pack({ home: Array(7).fill('map') }),
      pack({ timetable: [sample, sample] }), pack({ bookmarks: [...data.bookmarks, ...data.bookmarks] }),
    ];
    for (const value of invalid) expect(() => readBackup(value)).toThrow();
    expect(localStorage.length).toBe(0);
  });

  it('检测预览期间的新写入，空间不足自动还原已写入的类别', () => {
    const first = previewRestore(data);
    write('arrival', ['shared-card']);
    expect(() => applyRestore(first, fields)).toThrow(/已变化/);
    expect(localRecords().timetable).toEqual([]);
    write('saved', [{ title: '原书签', path: 'tools/' }]);
    const current = localRecords();
    const next = previewRestore(data);
    const setter = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (name, value) {
      if (name === key('pinned-phones')) throw new DOMException('full', 'QuotaExceededError');
      return setter.call(this, name, value);
    });
    expect(() => applyRestore(next, fields)).toThrow(/原有记录已保留/);
    expect(localRecords()).toEqual(current);
    expect(localStorage.getItem(key('timetable'))).toBeNull();
  });
});

describe('换机预览', () => {
  function display() {
    document.body.innerHTML = readFileSync('docs/tools/backup.md', 'utf8');
    const page = get('[data-ujn-backup]');
    mount(page);
    mount(page);
  }
  function file(value, size = 400) {
    const input = get('[data-backup-file]');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'my.json', size, text: async () => value }] });
    input.dispatchEvent(new Event('change'));
  }
  it('无记录时提示，读文件后确认才保存，可逐类取消和重新选择', async () => {
    display();
    const apply = get('[data-backup-apply]');
    expect(apply.disabled).toBe(true);
    expect(get('[data-backup-empty]').hidden).toBe(false);
    expect(get('[data-backup-list]').hidden).toBe(true);
    get('[data-backup-start]').click();
    expect(document.activeElement).toBe(get('[data-backup-pick]'));
    expect(location.hash).toBe('#restore');
    file(pack(data));
    await vi.waitFor(() => expect(apply.disabled).toBe(false));
    expect(localStorage.length).toBe(0);
    get('[data-backup-all]').click();
    expect(apply.disabled).toBe(true);
    get('input[value=campus]').click();
    apply.click();
    expect(localRecords().campus).toEqual(['main']);
    expect(localRecords().bookmarks).toEqual([]);
    expect(get('[data-backup-status]').textContent).toMatch(/已恢复 1 类/);
    expect(get('input[value=campus]').disabled).toBe(true);
    get('[data-operation=export]').click();
    expect(get('input[value=campus]').checked).toBe(true);
    expect(get('[data-backup-empty]').hidden).toBe(true);
    expect(get('input[value=bookmarks]')).toBe(null);
    get('input[value=campus]').click();
    write('arrival', ['main-gates']);
    window.dispatchEvent(new StorageEvent('storage', { key: key('arrival') }));
    expect(get('input[value=campus]').checked).toBe(false);
    expect(get('input[value=arrival]').checked).toBe(false);
  });
  it('拒绝大文件并忽略离开恢复选项后的迟到内容', async () => {
    history.replaceState({}, '', '/tools/backup/#restore');
    display();
    file('abc', 9000000);
    expect(get('[data-backup-status]').textContent).toContain('超过');
    file(pack(data));
    get('[data-operation=export]').click();
    await Promise.resolve();
    expect(get('[data-backup-apply]').disabled).toBe(true);
    expect(localStorage.length).toBe(0);
    expect(get('[data-backup-name]').textContent).not.toContain('my.json');
  });
});
