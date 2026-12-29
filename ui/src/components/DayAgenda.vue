<script setup>
import { ref, shallowRef, watch, computed } from 'vue';
import { ElButton } from 'element-plus';
import { listen } from '../runtime.js';
import { theme } from '../appearance.js';
import { useHorizontalSwipe } from '../swipe.js';
import FieldCountdown from './FieldCountdown.vue';
import LibraryMark from './LibraryMark.vue';
import CampusDial from './CampusDial.vue';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ today: Object, source: Object, panel: HTMLElement, timetable: String, calendarURL: String, location: Object });
const { source } = props;
const today = computed(() => props.today.value);
const days = shallowRef(source.week(today.value));
const selected = ref(today.value);
const current = computed(() => days.value.find(day => day.date === selected.value) || days.value[0]);
const displayed = shallowRef({});
const place = props.location || shallowRef(null);
const clockTime = ref('');
const countMinutes = computed(() => displayed.value.state?.minutes <= 90 ? displayed.value.state.minutes : 0);
const table = computed(() => theme.value === 'journal' && Boolean(displayed.value.item));
const clock = computed(() => theme.value === 'clock');
const field = computed(() => theme.value === 'endfield');
const strip = ref(null);
useHorizontalSwipe(() => field.value ? strip.value : null, direction => {
  const next = days.value[days.value.indexOf(current.value) + direction];
  if (next) selected.value = next.date;
});
function dateKeys(event) {
  if (!field.value || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const buttons = [...strip.value.children];
  const index = buttons.indexOf(event.target) + step;
  if (!days.value[index]) return;
  selected.value = days.value[index].date;
  buttons[index].focus({ preventScroll: true });
}
const label = computed(() => {
  const item = displayed.value.item;
  if (!item) return '学期校历';
  if (displayed.value.state?.active) return '进行中';
  if (displayed.value.state) return item.kind === 'course' ? '下一节' : '下一项';
  return current.value.date === today.value ? '今日已结束' : source.shortDate(current.value.date);
});
const route = ref(null);
const expanded = ref(false);
const dayLink = computed(() => props.timetable + '#day-' + source.iso(current.value.date));

const previewItems = computed(() => {
  const list = current.value.items;
  if (expanded.value || (!table.value && !clock.value)) return list;
  const index = list.indexOf(displayed.value.item);
  const start = table.value ? Math.max(0, Math.min(list.length - 4, index - 1)) : Math.max(0, index);
  return list.slice(start, start + (table.value ? 4 : 3));
});
const showList = computed(() => table.value || (current.value.items.length > 1 && (clock.value || expanded.value)));
const refresh = source.clock(now => {
  displayed.value = source.describe(current.value, today.value, now);
  if (clock.value) clockTime.value = source.beijingTime(now);
  return clock.value || Boolean(displayed.value.state);
});
function loadWeek() {
  days.value = source.week(today.value);
  refresh();
}
listen(props.panel, 'schedulechange', loadWeek);
listen(document, 'ujn-restored', loadWeek);
watch(theme, refresh);
watch(today, stamp => {
  selected.value = stamp;
  loadWeek();
});
watch(selected, () => {
  expanded.value = false;
  refresh();
}, { immediate: true });

watch(() => displayed.value.item?.place, async (text, previous, invalidate) => {
  let active = true;
  invalidate(() => { active = false; });
  if (route.value === document.activeElement) props.panel.querySelector('.ujn-agenda-summary')?.focus({ preventScroll: true });
  place.value = null;
  if (!text) return;
  try {
    const point = await source.lookup(text);
    if (active) place.value = point;
  } catch {
    // 本地索引不可用时，仍能看见日程和原始地点。
  }
}, { immediate: true });
</script>

<template>
  <div class="ujn-home-heading">
    <h2 id="ujn-agenda">{{ current.date === today ? '今日日程' : source.shortDate(current.date) + '日程' }}</h2>
    <ElButton v-if="field && current.items.length > 1" text class="agenda-more" :aria-expanded="expanded"
              :aria-label="(expanded ? '收起' : '查看') + source.shortDate(current.date) + '全部 ' + current.items.length + ' 项'"
              aria-controls="agenda-all" @click="expanded = !expanded">
      {{ expanded ? '收起' : current.items.length + ' 项' }}<SiteIcon name="chevron" />
    </ElButton>
    <span v-if="!field" class="ujn-agenda-countdown" role="timer" :hidden="!displayed.countdown || (clock && countMinutes > 0)">
      {{ displayed.countdown }}
    </span>
    <a :href="timetable">完整课表 <SiteIcon name="chevron" /></a>
  </div>
  <div data-agenda-preview>
    <div ref="strip" class="ujn-agenda-strip" role="group" aria-label="选择本周日期" @keydown="dateKeys"
         :aria-description="field ? '左右滑动或用方向键切换本周日期' : null">
      <button v-for="day in days" :key="day.date" type="button" :aria-pressed="selected === day.date"
              :class="{ 'has-items': day.items.length }"
              :data-field-load="field && day.items.length ? Math.min(day.items.length, 4) : null"
              @click="selected = day.date">
        <span>{{ day.name }}</span>
        <span class="ujn-visually-hidden">，{{ day.month }}月</span>
        <time :datetime="source.iso(day.date)" :aria-current="day.date === today ? 'date' : undefined">{{ day.day }}</time>
        <span class="ujn-visually-hidden">日，{{ day.items.length }} 项日程</span>
      </button>
    </div>
    <div v-if="clock" class="agenda-clock" role="timer">
      <div>
        <span>{{ countMinutes ? (displayed.state.active ? '距离结束还有' : '距离开始还有') : '北京时间' }}</span>
        <div class="clock-value" :class="{ now: !countMinutes }">
          {{ countMinutes || clockTime }}<small v-if="countMinutes">分钟</small>
        </div>
      </div>
      <CampusDial :time="clockTime" :show-time="!!countMinutes" />
    </div>
    <a v-if="!table" class="ujn-agenda-summary" aria-live="polite"
       :href="displayed.item ? dayLink : calendarURL + '#date-' + source.iso(current.date)"
       :class="{ 'is-active': displayed.state?.active }" :style="{ '--agenda-progress': (displayed.state?.progress || 0) + '%' }">
      <LibraryMark v-if="theme === 'agenda'" />
      <span class="summary-text">
        <span class="summary-label">{{ label }}</span>
        <strong>{{ displayed.title }}</strong>
        <small>{{ displayed.item ? displayed.item.start + ' – ' + displayed.item.end : displayed.detail }}</small>
        <span v-if="field && displayed.countdown" class="ujn-agenda-countdown" role="timer">
          <FieldCountdown :text="displayed.countdown" />
        </span>
        <span v-if="displayed.item?.place" class="ujn-agenda-place"><SiteIcon name="place" />{{ displayed.item.place }}</span>
      </span>
      <SiteIcon name="chevron" />
    </a>
    <ol v-if="current.items.length" id="agenda-all" class="agenda-day-list" :hidden="!showList">
      <li v-for="item in previewItems" :key="item.id" :class="{ current: item === displayed.item }">
        <a :href="dayLink" :class="{ 'ujn-agenda-summary': table && item === displayed.item }">
          <time>{{ item.start }}</time>
          <span><strong>{{ item.title }}</strong><small v-if="table && item === displayed.item && displayed.status">{{ label }}</small></span>
          <span class="row-place">{{ item.place || item.end }}</span>
        </a>
      </li>
    </ol>
    <ElButton v-if="!field && current.items.length > 1 && (expanded || !showList || previewItems.length < current.items.length)"
              text class="agenda-more" :aria-expanded="expanded" aria-controls="agenda-all" @click="expanded = !expanded">
      {{ expanded ? '收起' : '查看' }}{{ source.shortDate(current.date) }}全部 {{ current.items.length }} 项
      <SiteIcon name="chevron" />
    </ElButton>
  </div>
  <div class="ujn-agenda-actions">
    <a class="ujn-agenda-add" data-add-event :href="timetable + '#new-' + source.iso(current.date)"
       :aria-label="'为' + source.shortDate(current.date) + '添加日程'">
      <SiteIcon name="plus" />添加日程
    </a>
    <a v-if="!place" :href="timetable + '#lexsched'"><SiteIcon name="calendar" />导入课表</a>
    <a v-else ref="route" class="ujn-agenda-route" :href="place.url"
       :aria-label="'看地图，查看' + place.label"><SiteIcon name="place" />看地图</a>
  </div>
</template>
