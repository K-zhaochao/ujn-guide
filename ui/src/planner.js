import { h, shallowRef } from 'vue';
import { enhance } from './runtime.js';
import { calendarReview } from './calendar-review.js';
import PlannerPanel from './components/PlannerPanel.vue';
import LessonRange from './components/LessonRange.vue';

// 仅打开导入窗口才加载勾选视图。切换来源、跨标签核对、关闭时都释放上一次数据。
export async function loadReview() {
  try {
    const { default: ImportReview } = await import('./components/ImportReview.vue');
    return host => {
      const data = shallowRef(null);
      let revision = 0;
      const panel = {
        name: 'ImportReview',
        render: () => data.value && h(ImportReview, { key: revision, data: data.value }),
      };
      if (!enhance(host, panel)) return null;
      return {
        show(value) { revision++; data.value = value; },
        clear() { data.value = null; },
      };
    };
  } catch (error) {
    console.warn('使用原有课表导入预览', error);
  }
}

// 快照使用浅引用。课表中的课程对象和地点、冲突、倒计时共用相同的身份。
export function connect(panel, api) {
  const state = shallowRef(null);
  const live = shallowRef(new Map());
  if (!enhance(panel, PlannerPanel, { source: { api, state, live } })) return null;
  const range = shallowRef(null);
  if (api.range && api.periods.length) enhance(api.range, LessonRange, { source: { api, range } });
  return {
    loadReview,
    calendarReview,
    updateRange(start, end) { range.value = { start, end }; },
    resetRange() { range.value = null; },
    show(next) { state.value = next; },
    tick(now, currentSlots) {
      const { view, today, selected, days } = state.value;
      const visible = view === 'week' || (view === 'day' && selected === today);
      live.value = currentSlots(visible ? days.get(today) || [] : [], today, now);
      return live.value.size > 0;
    },
  };
}
