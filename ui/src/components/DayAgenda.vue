<script setup>
import { ref, shallowRef, watch, computed } from 'vue';
import { ElButton } from 'element-plus';
import { listen } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ today: Object, source: Object, panel: HTMLElement, timetable: String, calendarURL: String });
const { source } = props;
const today = computed(() => props.today.value);
const days = shallowRef(source.week(today.value));
const selected = ref(today.value);
const current = computed(() => days.value.find(day => day.date === selected.value) || days.value[0]);
const displayed = shallowRef({});
const place = shallowRef(null);
const summary = ref(null);
const route = ref(null);
const expanded = ref(false);
const dayLink = computed(() => props.timetable + '#day-' + source.iso(current.value.date));

const refresh = source.clock(now => {
  displayed.value = source.describe(current.value, today.value, now);
  return Boolean(displayed.value.state);
});
function loadWeek() {
  days.value = source.week(today.value);
  refresh();
}
listen(props.panel, 'schedulechange', loadWeek);
listen(document, 'ujn-restored', loadWeek);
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
  if (route.value === document.activeElement) summary.value?.focus({ preventScroll: true });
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
    <h2 id="ujn-agenda">我的日程</h2>
    <span class="ujn-agenda-countdown" role="timer" :hidden="!displayed.countdown">
      {{ displayed.countdown }}
    </span>
    <a :href="timetable">完整课表 <SiteIcon name="chevron" /></a>
  </div>
  <div data-agenda-preview>
    <div class="ujn-agenda-strip" role="group" aria-label="选择本周日期">
      <button v-for="day in days" :key="day.date" type="button" :aria-pressed="selected === day.date"
              :class="{ 'has-items': day.items.length }" @click="selected = day.date">
        <span>{{ day.name }}</span>
        <span class="ujn-visually-hidden">，{{ day.month }}月</span>
        <time :datetime="source.iso(day.date)" :aria-current="day.date === today ? 'date' : undefined">{{ day.day }}</time>
        <span class="ujn-visually-hidden">日，{{ day.items.length }} 项日程</span>
      </button>
    </div>
    <a ref="summary" class="ujn-agenda-summary" aria-live="polite"
       :href="displayed.item ? dayLink : calendarURL + '#date-' + source.iso(current.date)"
       :class="{ 'is-active': displayed.state?.active }" :style="{ '--agenda-progress': (displayed.state?.progress || 0) + '%' }">
      <SiteIcon :name="displayed.item ? 'clock' : 'calendar'" />
      <span>
        <strong>{{ displayed.title }}</strong>
        <small>{{ displayed.detail }} <span v-if="displayed.item?.place" class="ujn-agenda-place">{{ displayed.item.place }}</span></small>
      </span>
      <SiteIcon name="chevron" />
    </a>
    <template v-if="current.items.length > 1">
      <ElButton text class="agenda-more" :aria-expanded="expanded" aria-controls="agenda-all" @click="expanded = !expanded">
        {{ expanded ? '收起' : '查看' }}{{ source.shortDate(current.date) }}全部 {{ current.items.length }} 项
        <SiteIcon name="chevron" />
      </ElButton>
      <ol id="agenda-all" class="agenda-day-list" :hidden="!expanded">
        <li v-for="item in current.items" :key="item.id" :class="{ current: item === displayed.item }">
          <a :href="dayLink">
            <span>{{ item.start }}<small>{{ item.end }}</small></span>
            <span>{{ item.title }}<small v-if="item.place">{{ item.place }}</small></span>
          </a>
        </li>
      </ol>
    </template>
  </div>
  <div class="ujn-agenda-actions">
    <a class="ujn-agenda-add" data-add-event :href="timetable + '#new-' + source.iso(current.date)"
       :aria-label="'为' + source.shortDate(current.date) + '添加日程'">
      <SiteIcon name="plus" />添加日程
    </a>
    <a ref="route" class="ujn-agenda-route" :hidden="!place" :href="place?.url"
       :aria-label="place ? '看地图，查看' + place.label : undefined"><SiteIcon name="place" />看地图</a>
  </div>
</template>

<style>
.ujn-home-agenda .el-button.agenda-more {
  margin-block: -.36rem;
  min-height: 40px;
  width: 100%;
  color: var(--ujn-action);
  font-size: .68rem;
}
.ujn-home-agenda .agenda-more svg { width: .78rem; height: .78rem; margin-left: .25rem; transform: rotate(90deg); }
.ujn-home-agenda .agenda-more[aria-expanded=true] svg { transform: rotate(-90deg); }
.md-typeset .ujn-home-agenda :is(ol.agenda-day-list, .agenda-day-list > li) { margin: 0; padding: 0; list-style: none; }
.ujn-home-agenda .agenda-day-list a {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: .75rem;
  line-height: 1.55;
  padding: .44rem .4rem;
  border-top: 1px solid var(--ujn-border);
  color: var(--ujn-ink);
  overflow-wrap: anywhere;
  font-weight: 580;
}
.agenda-day-list li.current a, .agenda-day-list a:hover { color: var(--ujn-action); }
.agenda-day-list a > span:first-child { font-variant-numeric: tabular-nums; }
.ujn-home-agenda .agenda-day-list small { display: block; color: var(--ujn-muted); font-weight: 450; font-size: .66rem; opacity: 1; }
@media (min-width: 941px) {
  .ujn-home-dashboard:has(.agenda-more[aria-expanded=true]) .ujn-home-services { align-self: start; }
}
</style>
