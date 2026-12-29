import { shallowRef } from 'vue';
import { enhance } from './runtime.js';
import PlannerPanel from './components/PlannerPanel.vue';
import LessonRange from './components/LessonRange.vue';

// 快照使用浅引用。课表中的课程对象和地点、冲突、倒计时共用相同的身份。
export function connect(panel, api) {
  const state = shallowRef(null);
  const live = shallowRef(new Map());
  if (!enhance(panel, PlannerPanel, { source: { api, state, live } })) return null;
  const range = shallowRef(null);
  if (api.range && api.periods.length) enhance(api.range, LessonRange, { source: { api, range } });
  return {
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
