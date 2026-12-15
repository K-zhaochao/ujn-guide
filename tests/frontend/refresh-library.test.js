// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }));
vi.mock('node:fs/promises', () => ({ readFile: vi.fn(), rename: vi.fn(), writeFile: vi.fn() }));

const origin = 'https://example.github.io';
const page = '<link rel="canonical" href="' + origin + '/ujn-guide/tools/library/">' +
  '<div class="ujn-library" data-ujn-library="live"></div>';
const course = {
  id: 'os', name: '操作系统', category: '课程', aliases: [], files: 1, papers: 0, questions: 0,
};
const body = JSON.stringify({ version: 1, courses: [{ ...course, extra: '不收录' }] }, null, 2);

beforeEach(() => {
  vi.resetModules();
  readFile.mockResolvedValue(page);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('发布资料库', () => {
  it.each(['', 'https://example.com', 'null'])('响应头为 "%s" 时只在目录写入成功后切换到站内数据', async allowed => {
    execFileSync.mockReturnValue(body + '\n\n' + allowed);
    await import('../../scripts/site/refresh_library.mjs');
    expect(execFileSync).toHaveBeenCalledTimes(1);
    expect(execFileSync.mock.calls[0][1]).toContain('Origin: ' + origin);
    const [[, json], [path, html]] = writeFile.mock.calls;
    expect(JSON.parse(json)).toEqual({ version: 1, snapshotDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), courses: [course] });
    expect(rename.mock.invocationCallOrder[0]).toBeLessThan(writeFile.mock.invocationCallOrder[1]);
    expect(path.pathname).toMatch(/\/site\/tools\/library\/index.html$/);
    expect(html).toBe(page.replace('"live"', '"snapshot"'));
  });

  it.each(['*', origin])('允许 %s 时保留实时读取，重复发布也能切回', async allowed => {
    readFile.mockResolvedValue(page.replace('"live"', '"snapshot"'));
    execFileSync.mockReturnValue(body + '\n' + allowed);
    await import('../../scripts/site/refresh_library.mjs');
    expect(writeFile.mock.calls.at(-1)[1]).toBe(page);
  });

  it('无法确定部署来源时仍更新备份，保留实时读取', async () => {
    readFile.mockResolvedValue('<div data-ujn-library="live"></div>');
    execFileSync.mockReturnValue(body + '\n');
    await import('../../scripts/site/refresh_library.mjs');
    expect(execFileSync.mock.calls[0][1]).not.toContain('--header');
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(rename).toHaveBeenCalledTimes(1);
  });

  it.each(['timeout', 'invalid'])('%s 时不覆盖原目录或标记', async failure => {
    if (failure === 'timeout') execFileSync.mockImplementationOnce(() => { throw new Error('timeout'); });
    else execFileSync.mockReturnValue('{"version":1,"courses":[]}\n');
    await import('../../scripts/site/refresh_library.mjs');
    expect(writeFile).not.toHaveBeenCalled();
    expect(rename).not.toHaveBeenCalled();
  });
});
