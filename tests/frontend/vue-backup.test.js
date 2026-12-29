import { readFileSync } from 'node:fs';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as backup from '../../docs/javascripts/backup.js';
import { mountBackup } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';

const get = selector => document.querySelector(selector);
const pack = data => JSON.stringify({ format: 'ujn-personal', version: 1, data });
const click = async selector => {
  get(selector).click();
  await nextTick();
};
function choose(text) {
  const input = get('[data-backup-file]');
  Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'backup.json', size: 123, text }] });
  input.dispatchEvent(new Event('change'));
}
beforeEach(async () => {
  localStorage.clear();
  history.replaceState({}, '', '/tools/backup/#restore');
  document.body.innerHTML = readFileSync('docs/tools/backup.md', 'utf8');
  await mountBackup(document.body, get('[data-ujn-backup]'), backup);
});
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  history.replaceState({}, '', '/');
  localStorage.clear();
});

describe('换机备份的 Vue 预览与选择', () => {
  it('不预选已有校区，重新选择无冲突项只能合并清单，不改变本机偏好', async () => {
    localStorage.setItem('ujn:/:arrival-campus-v1', '["main"]');
    choose(async () => pack({ campus: ['shungeng'], arrival: ['shared-card'] }));
    await vi.waitFor(() => expect(get('[data-safe-selection]')).not.toBeNull());
    expect(backup.localRecords().arrival).toEqual([]);
    expect(get('input[value=campus]').checked).toBe(false);
    await click('[data-backup-all]');
    expect(get('[data-backup-prior]')).not.toBeNull();
    await click('[data-safe-selection]');
    await click('[data-backup-apply]');
    expect(backup.localRecords().campus).toEqual(['main']);
    expect(backup.localRecords().arrival).toEqual(['shared-card']);
    expect(get('[data-backup-status]').textContent).toContain('已恢复 1 类');
  });
  it('切页后丢弃迟到的文件，预览后遇到其他窗口的修改会停止写入', async () => {
    let finish;
    choose(() => new Promise(done => { finish = done; }));
    await click('[data-operation=export]');
    finish(pack({ campus: ['main'] }));
    await nextTick();
    await click('[data-operation=restore]');
    expect(get('input[value=campus]')).toBeNull();
    choose(async () => pack({ campus: ['shungeng'] }));
    await vi.waitFor(() => expect(get('input[value=campus]')?.checked).toBe(true));
    localStorage.setItem('ujn:/:arrival-campus-v1', '["main"]');
    await click('[data-backup-apply]');
    expect(backup.localRecords().campus).toEqual(['main']);
    expect(get('[data-backup-status]').textContent).toContain('本机记录已变化');
  });
});
