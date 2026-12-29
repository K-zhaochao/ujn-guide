// 主题设置可单独备份。只接受固定编号和明暗选项，不接收 CSS、网址或任意属性。
export const themes = [
  { id: 'endfield', name: '终末地', note: '教学周与校区地图' },
  { id: 'agenda', name: '清爽日程', note: '日期与下一节课' },
  { id: 'journal', name: '济大校刊', note: '校园实景与日课表' },
  { id: 'sign', name: '校园路标', note: '搜索与校区地图' },
  { id: 'clock', name: '课间时钟', note: '倒计时与时间轴' },
];
export const modes = { system: '跟随系统', light: '浅色', dark: '深色' };
export const defaults = { theme: 'endfield', mode: 'system', clockMode: 'dark' };
export const validAppearance = data => themes.some(({ id }) => id === data?.theme)
  && [data.mode, data.clockMode].every(value => typeof value === 'string' && Object.hasOwn(modes, value));
export const appearanceFields = ({ theme, mode, clockMode }) => ({ theme, mode, clockMode });
export const currentMode = ({ theme, mode, clockMode }) => theme === 'clock' ? clockMode : mode;
export const appearanceLabel = data => themes.find(({ id }) => id === data.theme).name + ' · ' + modes[currentMode(data)];
