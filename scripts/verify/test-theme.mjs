import assert from 'node:assert/strict';

export const theme = process.env.UJN_THEME;
if (theme) assert(['endfield', 'agenda', 'journal', 'sign', 'clock'].includes(theme), '未知主题 ' + theme);

// 仅初始化本机测试页，不碰第三方 iframe、下载页或新设备恢复出来的偏好。
export async function seedTheme(context, base) {
  if (!theme) return;
  await context.addInitScript(({ href, key, theme }) => {
    if (self !== top || !location.href.startsWith(href)) return;
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, JSON.stringify([{ theme, mode: 'system', clockMode: 'system' }]));
    }
  }, { href: base.href, key: 'ujn:' + base.pathname + ':appearance-v1', theme });
}
