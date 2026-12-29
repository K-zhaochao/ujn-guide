<script setup>
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Calendar, Search } from '@element-plus/icons-vue';
import { normalize } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';
import PlannerItem from './PlannerItem.vue';

const props = defineProps({ source: Object });
const { api, state } = props.source;
const { DAY, WEEK, weekdays, shortDate, weekday, iso, validDate } = api;
const strip = ref(null);
const places = shallowRef(new Map());
const query = ref('');
const category = ref('');
const categories = computed(() => [
  ['', '全部'], ...Object.entries(api.kinds), ...(state.value.conflicts.size ? [['conflict', '有冲突']] : []),
]);
const listed = computed(() => {
  if (state.value?.view !== 'list') return [];
  const terms = normalize(query.value).split(/\s+/);
  return state.value.entries.filter(item => {
    if (category.value === 'conflict' ? !state.value.conflicts.has(item.id) :
        category.value && item.kind !== category.value) return false;
    if (!terms[0]) return true;
    const text = normalize([item.title, item.place, item.teacher, item.start, item.end, api.kinds[item.kind], api.description(item)].join(' '));
    return terms.every(term => text.includes(term));
  });
});
const week = computed(() => weekdays.map((name, index) => {
  const stamp = state.value.first + index * DAY;
  const items = state.value.days.get(stamp) || [];
  const slots = [[], [], []];
  for (const item of items) slots[item.start < '12:00' ? 0 : item.start < '18:00' ? 1 : 2].push(item);
  return {
    name, stamp, items, slots, date: iso(stamp), number: new Date(stamp).getUTCDate(),
    label: shortDate(stamp) + ' 周' + name,
  };
}));
const slots = computed(() => {
  const found = [0, 1, 2].filter(i => week.value.some(day => day.slots[i].length));
  return found.length ? found : [0];
});
const selected = computed(() => week.value[weekday(state.value.selected)]);
const total = computed(() => week.value.reduce((sum, day) => sum + day.items.length, 0));
const others = computed(() => week.value.filter(day => day.stamp !== state.value.selected && day.items.length));
const title = computed(() => {
  const { view, selected: date, today } = state.value;
  return view === 'week' ? '整周安排' : view === 'list' ? '全部安排' :
    (date === today ? '今天 · ' : '') + selected.value.label;
});

watch(state, (snapshot, last, onCleanup) => {
  if (last?.view !== snapshot.view || (category.value === 'conflict' && !snapshot.conflicts.size)) clearFilters();
  places.value = new Map();
  if (snapshot.view !== 'day' || !selected.value.items.some(item => item.place)) return;
  let active = true;
  onCleanup(() => { active = false; });
  api.locationsFor(selected.value.items).then(items => { if (active) places.value = items; })
    .catch(() => { /* 地点索引不可用时仍可查看和编辑课程。 */ });
});
function clearFilters() { query.value = ''; category.value = ''; }
function print() { window.print(); }
function move(amount) { api.go(state.value.selected + amount); }
async function choose(date, focus = false) {
  api.go(date, 'day');
  if (focus) {
    await nextTick();
    strip.value?.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
  }
}
function dateKeys(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const index = [...strip.value.children].indexOf(event.target);
  if (index < 0) return;
  const positions = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: 6, PageUp: index - 7, PageDown: index + 7 };
  if (!Object.hasOwn(positions, event.key)) return;
  event.preventDefault();
  choose(state.value.first + positions[event.key] * DAY, true);
}
function jumpDate(event) {
  const field = event.target;
  if (validDate(field.value)) api.go(Date.parse(field.value));
  else field.value = iso(state.value.selected);
}

// 单指在周历内横滑。保留系统边缘手势、表单操作、捏合缩放和纵向滚动。
let gesture;
function start(event) {
  gesture = null;
  if (event.touches.length !== 1 || event.target.closest('select,input,.plan-jump')) return;
  const touch = event.touches[0];
  if (touch.clientX <= 24 || touch.clientX >= innerWidth - 24) return;
  gesture = { x: touch.clientX, y: touch.clientY, at: event.timeStamp };
}
function cancelScroll(event) {
  if (gesture && (event.touches.length !== 1 || Math.abs(event.touches[0].clientY - gesture.y) > 35)) gesture = null;
}
function end(event) {
  const origin = gesture;
  gesture = null;
  if (!origin || event.touches.length || !event.changedTouches.length || event.timeStamp - origin.at > 850) return;
  const dx = event.changedTouches[0].clientX - origin.x;
  const dy = event.changedTouches[0].clientY - origin.y;
  if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 2.2) return;
  move((dx > 0 ? -1 : 1) * (state.value.view === 'day' ? DAY : WEEK));
}
</script>

<template>
  <template v-if="state">
    <div v-if="state.view !== 'list'" class="plan-week" data-week-panel
         @touchstart.passive="start" @touchmove.passive="cancelScroll" @touchend.passive="end" @touchcancel="gesture = null">
      <div class="plan-header">
        <button type="button" class="ujn-icon-button" data-earlier aria-label="上一周"
                :disabled="!validDate(iso(state.selected - WEEK))" @click="move(-WEEK)"><SiteIcon name="chevron" /></button>
        <div role="status"><strong data-week-label>{{ state.weekLabel }}</strong><small data-week-dates>{{ state.weekDates }}</small></div>
        <button type="button" class="ujn-icon-button" data-later aria-label="下一周"
                :disabled="!validDate(iso(state.selected + WEEK))" @click="move(WEEK)"><SiteIcon name="chevron" /></button>
      </div>
      <div ref="strip" class="plan-dates" role="group" aria-label="选择日期" data-week-days
           :hidden="state.view !== 'day'" @keydown="dateKeys">
        <button v-for="day in week" :key="day.name" type="button" :aria-pressed="day.stamp === state.selected"
                :disabled="!validDate(day.date)" :title="day.label + '，' + day.items.length + ' 项'"
                :aria-description="shortDate(day.stamp) + (day.items.length ? '' : '，暂无日程')"
                @click="choose(day.stamp)">
          <span>周{{ day.name }}</span>
          <time :datetime="day.date" :aria-current="day.stamp === state.today ? 'date' : undefined">{{ day.number }}</time>
          <small>{{ day.items.length ? day.items.length + ' 项' : '' }}</small>
        </button>
      </div>
      <div class="plan-jump">
        <select aria-label="选择学期和教学周" data-plan-week :value="state.withinTerm ? String(state.first) : ''"
                @change="api.jumpWeek(Number($event.target.value))">
          <option value="" disabled>选择学期和周次</option>
          <optgroup v-for="term in api.optionsByTerm" :key="term.label" :label="term.label">
            <option v-for="option in term.options" :key="option.value" :value="option.value">{{ option.label }}</option>
          </optgroup>
        </select>
        <button type="button" class="plan-button" data-now :disabled="state.selected === state.today" @click="api.go(state.today)">回到今天</button>
        <label v-if="state.view === 'day'" class="plan-pick-date" title="跳至指定日期">
          <Calendar aria-hidden="true" />
          <input type="date" min="1900-01-01" max="2199-12-31" :value="selected.date"
                 aria-label="跳至指定日期" @change="jumpDate">
        </label>
        <button v-else type="button" class="plan-button" data-print-week @click="print">打印本周</button>
      </div>
    </div>
    <div v-else-if="state.entries.length" class="plan-filters" role="search" aria-label="筛选课表">
      <ElInput v-model="query" :prefix-icon="Search" size="large" aria-label="搜索日程" autocomplete="off"
               placeholder="搜课程、地点或时间" enterkeyhint="search" maxlength="80" type="search"
               @keydown.esc="clearFilters" @keydown.enter="!$event.isComposing && $event.target.blur()" />
      <div role="group" aria-label="按日程类型筛选">
        <ElButton v-for="[key, name] in categories" :key="key" text :aria-pressed="key === category"
                  :data-filter-kind="key" @click="category = key">{{ name }}</ElButton>
      </div>
    </div>
    <div class="plan-title">
      <h2 data-list-label>{{ title }}</h2>
      <span data-total role="status">{{ state.view === 'list' ? listed.length + ' 项 · 重复日程合并显示' : '本周共 ' + total + ' 项' }}</span>
    </div>
    <div data-events :class="{ 'plan-matrix': state.view === 'week' }"
         :style="state.view === 'week' ? { '--plan-tracks': slots.length + 1 } : undefined">
      <template v-if="state.view === 'week'">
        <section v-for="day in week" :key="day.stamp" class="plan-column">
          <button type="button" class="plan-day-heading" :disabled="!validDate(day.date)"
                  :title="'查看' + day.label + '，共 ' + day.items.length + ' 项'"
                  :aria-current="day.stamp === state.today ? 'date' : undefined" @click="choose(day.stamp, true)">
            <strong>周{{ day.name }}</strong><small>{{ shortDate(day.stamp) }}</small>
            <span v-if="!day.items.length">暂无安排</span>
          </button>
          <div v-for="part in slots" :key="part" class="plan-cell">
            <PlannerItem v-for="item in day.slots[part]" :key="item.id" :item="item" :source="source" :date="day.stamp" />
          </div>
        </section>
      </template>
      <template v-else-if="state.view === 'day' && selected.items.length">
        <div v-for="item in selected.items" :key="item.id" class="plan-day-entry">
          <PlannerItem :item="item" :source="source" :date="state.selected" />
          <template v-if="places.has(item.id)">
            <div v-if="places.get(item.id).room" class="plan-locate">
              <button type="button" class="plan-find-room" aria-haspopup="dialog"
                      :aria-label="'教室，查看十教 ' + places.get(item.id).room.title + ' 的位置'"
                      @click="api.openRoom(places.get(item.id).room)">教室</button>
              <a class="plan-map" :href="places.get(item.id).url" :aria-label="'地图，查看' + places.get(item.id).label"><SiteIcon name="place" />地图</a>
            </div>
            <a v-else class="plan-map" :href="places.get(item.id).url" :aria-label="'地图，查看' + places.get(item.id).label"><SiteIcon name="place" />地图</a>
          </template>
        </div>
      </template>
      <template v-else-if="state.view === 'list' && state.entries.length">
        <PlannerItem v-for="item in listed" :key="item.id" :item="item" :source="source" />
        <div v-if="!listed.length" class="plan-empty">
          <strong>没有找到匹配的安排</strong>
          <ElButton text type="primary" @click="clearFilters">清除筛选</ElButton>
        </div>
      </template>
      <div v-else class="plan-empty">
        <SiteIcon name="calendar" />
        <strong>{{ state.view === 'list' ? '还没有日程' : '这一天暂时没有安排' }}</strong>
        <button type="button" aria-haspopup="dialog" @click="api.edit()">添加课程、考试或事项<SiteIcon name="arrow" /></button>
      </div>
    </div>
    <div v-if="state.view === 'day' && others.length" data-other-days>
      <h3>同周其他安排</h3>
      <button v-for="day in others" :key="day.stamp" type="button" class="plan-day-link" @click="choose(day.stamp, true)">
        <strong>{{ day.label }}</strong><span>{{ day.items[0].start }} {{ day.items[0].title }}</span>
        <small>{{ day.items.length }} 项</small><SiteIcon name="chevron" />
      </button>
    </div>
  </template>
</template>

<style>
[data-campus-component=PlannerPanel] .plan-week { touch-action: pan-y pinch-zoom; border-radius: var(--ujn-edge); }
[data-campus-component=PlannerPanel] .plan-dates { gap: .18rem; margin-block: .55rem .42rem; }
[data-campus-component=PlannerPanel] .plan-dates button { border-radius: var(--ujn-field); font-weight: 500; }
[data-campus-component=PlannerPanel] .plan-dates button:not([aria-pressed=true]) { background: transparent; }
[data-campus-component=PlannerPanel] .plan-dates small { font-weight: 450; min-height: .83rem; }
[data-campus-component=PlannerPanel] .plan-jump { gap: .36rem; }
[data-campus-component=PlannerPanel] .plan-jump .plan-button { padding-inline: .6rem; }
.plan-pick-date {
  position: relative;
  width: 44px;
  height: 44px;
  overflow: hidden;
  display: grid;
  place-items: center;
  border: 1px solid var(--ujn-border);
  border-radius: var(--ujn-field);
  background: var(--ujn-surface);
  color: var(--ujn-action);
}
.plan-pick-date svg { width: .96rem; }
.plan-pick-date:focus-within { outline: 2px solid var(--ujn-action); outline-offset: 1px; }
.ujn-planner .plan-pick-date input[type=date] {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 0;
  margin: 0;
  cursor: pointer;
  opacity: 0;
}
.plan-pick-date input::-webkit-calendar-picker-indicator { position: absolute; inset: 0; height: 100%; width: 100%; padding: 0; margin: 0; cursor: pointer; }
.plan-filters { margin-top: .78rem; }
.plan-filters [role=group] { display: flex; gap: .24rem; margin-top: .36rem; }
.plan-filters .el-button.is-text { flex: 1; height: 44px; padding: 0; color: var(--ujn-muted); font-size: .7rem; }
.plan-filters .el-button.is-text[aria-pressed=true] { background: var(--ujn-soft); color: var(--ujn-action); box-shadow: inset 0 0 0 1px var(--ujn-ring); }
[data-campus-component=PlannerPanel] .plan-empty, [data-campus-component=PlannerPanel] .plan-column { border-radius: var(--ujn-edge); }
@media (max-width: 600px) {
  .ujn-planner [data-campus-component=PlannerPanel] .plan-week { border: 1px solid var(--ujn-border); padding: .55rem .36rem; }
  .ujn-planner .plan-filters .el-input__wrapper { background: var(--ujn-surface); }
  .ujn-planner .plan-filters .el-button:not([aria-pressed=true]) { background: var(--ujn-surface); }
  [data-campus-component=PlannerPanel] .plan-jump { border-top: 1px solid var(--ujn-border); padding-top: .5rem; }
  .ujn-page [data-campus-component=PlannerPanel] .plan-jump select:not([multiple], [size]) {
    min-width: 0;
    flex: 1;
    max-width: 10rem;
    padding-left: .42rem;
    font-size: .72rem;
    height: 44px;
  }
  [data-campus-component=PlannerPanel] .plan-jump .plan-button { padding-inline: .36rem; }
  [data-campus-component=PlannerPanel] .plan-header button { background: transparent; }
  [data-campus-component=PlannerPanel] .plan-title { margin-top: .8rem; }
  [data-campus-component=PlannerPanel] .plan-dates button { padding-block: .24rem .14rem; }
}
@media (max-width: 370px) {
  [data-campus-component=PlannerPanel] .plan-jump { gap: .24rem; }
  [data-campus-component=PlannerPanel] .plan-dates { gap: .06rem; }
  [data-campus-component=PlannerPanel] .plan-jump .plan-button { font-size: .63rem; }
}
</style>
