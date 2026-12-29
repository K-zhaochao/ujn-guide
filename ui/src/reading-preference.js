import { ref } from 'vue';
import { rootURL } from './runtime.js';

const tag = document.querySelector('meta[name="ujn-readership"]');
// 只在正式站点和指定部署路径启用。预览、镜像及未配置服务的构建不会请求统计域名。
export const endpoint = tag && tag.dataset.site === rootURL().href &&
  /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(tag.content) ? tag.content : '';
export const blocked = () => navigator.doNotTrack === '1' || window.doNotTrack === '1' ||
  navigator.globalPrivacyControl === true;
const prefix = 'ujn:' + (window.UJN_SITE_ROOT || '/') + ':reading';
export const readKey = prefix + '-off';
export const cooldownKey = prefix + ':cooldown';

function current() {
  if (blocked()) return false;
  try { return localStorage.getItem(readKey) !== '1'; } catch { return false; }
}

export const readingEnabled = ref(Boolean(endpoint) && current());
export function setReading(enabled) {
  readingEnabled.value = enabled && !blocked();
  try {
    if (readingEnabled.value) localStorage.removeItem(readKey);
    else {
      localStorage.setItem(readKey, '1');
      localStorage.removeItem(cooldownKey);
    }
    return true;
  } catch { return false; }
}
export function syncReading() {
  readingEnabled.value = Boolean(endpoint) && current();
}
