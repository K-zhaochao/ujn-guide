import { computed, ref } from 'vue';
import { currentMode, defaults } from '../../docs/javascripts/appearance.js';

// 各页面共享一处主题状态。切换时保留已打开的表单、当前日期和选中地点。
export const appearance = ref({ ...defaults });
export const theme = computed(() => appearance.value.theme);
export const colorMode = computed(() => currentMode(appearance.value));

// 同一份校区矢量图用 #night 切换调色板。使用独立查询串，避免 WebKit 沿用上次的位图。
const darkMap = ref(false);
export const mapArtwork = src => darkMap.value ? src + '?v=20261229-5#night' : src;

export function applyColors(darkSystem) {
  const dark = colorMode.value === 'system' ? darkSystem : colorMode.value === 'dark';
  darkMap.value = !!dark;
  const scheme = dark ? 'slate' : 'default';
  const option = document.querySelector('.md-header__option input[data-md-color-scheme="' + scheme + '"]');
  // Material 还用这对单选按钮更新原生控件、浏览器顶栏颜色和旧版外观偏好。
  if (option && !option.checked) option.click();
  document.body.dataset.mdColorScheme = scheme;
  document.documentElement.dataset.ujnTheme = theme.value;
}
