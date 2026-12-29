<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { ElButton, ElIcon } from 'element-plus';
import { ArrowLeft, ArrowRight, Calendar, Download, Plus } from '@element-plus/icons-vue';
import { listen } from '../runtime.js';
import { theme } from '../appearance.js';
import { useHorizontalSwipe } from '../swipe.js';
import { usePeriodMotion } from '../endfield.js';
import { listMemory } from '../list-memory.js';
import { calendarReview } from '../calendar-review.js';

const props = defineProps({ source: Object, root: HTMLElement, switches: HTMLElement });
const { source, root, switches } = props;
const prior = listMemory(root, 'school-dates', () => ({ stamp: selected.value, monthly: monthly.value }));
const fragment = source.fromHash(location.hash);
const today = ref(source.today);
const monthly = ref(prior?.monthly === true || fragment !== null);
const initial = source.within(prior?.stamp) ? prior.stamp : fragment ?? today.value;
const selected = ref(monthly.value && source.within(initial) ? initial : source.fit(initial));
const entries = shallowRef(source.read());
const active = computed(() => source.period(selected.value, monthly.value, entries.value));
const current = computed(() => active.value.selected);
const term = computed(() => current.value.term);
const events = computed(() => active.value.milestones);
const upcoming = computed(() => active.value.upcoming);
const schoolDays = computed(() => events.value.some(event => event.id !== 'exams'));
const exams = computed(() => events.value.some(event => event.id === 'exams'));
const showAll = ref(false);
const busy = ref(false);
const error = ref(false);
const grid = ref(null);
usePeriodMotion(grid, () => active.value.first);
useHorizontalSwipe(() => theme.value === 'endfield' ? grid.value : null, direction => {
  const date = direction > 0 ? active.value.next : active.value.previous;
  if (date != null) navigate(date);
});
let visibility;
const limit = 3;
const slots = shallowRef(new Map());
const displayed = computed(() => showAll.value ? current.value.items : current.value.items.slice(0, limit));
const resetDate = computed(() => monthly.value && source.within(today.value) ? today.value : source.fit(today.value));
const resetLabel = computed(() => {
  if (resetDate.value === today.value) return selected.value === today.value ? '今天' : '回到今天';
  if (selected.value !== resetDate.value) return '回到' + source.termAt(today.value).name;
  return today.value < term.value.start ? '尚未开学' : '学期结束';
});
const clock = source.clock(now => {
  slots.value = source.currentSlots(current.value.items, selected.value, now);
  return slots.value.size > 0;
});
function refresh() {
  entries.value = source.read();
  clock();
}
function navigate(stamp, month = monthly.value) {
  if (!source.within(stamp)) return;
  monthly.value = month;
  selected.value = month ? stamp : source.fit(stamp);
  if (location.hash.startsWith('#date-') && source.fromHash(location.hash) !== selected.value) {
    history.replaceState(history.state, '', location.pathname + location.search);
  }
}
function selectTerm(item) {
  navigate(source.fit(today.value, item));
}
async function showFragment() {
  const stamp = source.fromHash(location.hash);
  if (stamp === null || !root.isConnected) return;
  navigate(stamp, true);
  await nextTick();
  switches.scrollIntoView?.({ block: 'start' });
}
function label(cell) {
  return (cell.stamp === today.value ? '今天，' : '') + cell.description;
}
async function keydown(event) {
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  const key = event.key;
  let value;
  if (key === 'PageUp') value = active.value.previous;
  else if (key === 'PageDown') value = active.value.next;
  else value = source.move(selected.value, key, monthly.value);
  if (value == null) return;
  event.preventDefault();
  event.stopPropagation();
  navigate(value);
  await nextTick();
  grid.value?.querySelector('.date-cell[aria-pressed=true]')?.focus();
}
async function download() {
  if (busy.value) return;
  busy.value = true;
  error.value = false;
  try {
    const chosen = term.value;
    const review = await calendarReview(source.dialog);
    if (root.isConnected && term.value === chosen) await source.exportTerm(chosen, review);
  }
  catch { error.value = true; }
  finally { busy.value = false; }
}

watch(selected, () => { showAll.value = false; clock(); });
watch(term, value => {
  error.value = false;
  source.panels.forEach((panel, i) => { panel.hidden = source.terms[i] !== value; });
}, { immediate: true });
listen(window, 'hashchange', showFragment);
listen(window, 'ujn-fragment', showFragment);
listen(window, 'storage', event => {
  if (!event.key || event.key === source.storageKey) refresh();
});
listen(document, 'ujn-restored', refresh);
listen(root, 'schedulechange', refresh);
onMounted(() => {
  switches.hidden = false;
  switches.classList.add('school-terms', 'campus-ui');
  // 手机端右下角的回顶按钮会压到日期、当天课表或添加日程。离开交互区后再让它浮出。
  if ('IntersectionObserver' in window) {
    visibility = new IntersectionObserver(([entry]) => {
      root.classList.toggle('school-visible', entry.isIntersecting);
    }, { rootMargin: '-64px 0px -56px' });
    visibility.observe(grid.value.closest('.school-view'));
  }
  if (fragment !== null && !prior) showFragment();
  source.watchDate(stamp => {
    if (stamp === today.value) return;
    const follow = selected.value === resetDate.value;
    today.value = stamp;
    if (follow) navigate(resetDate.value);
    refresh();
  });
  clock();
});
onUnmounted(() => {
  visibility?.disconnect();
  root.classList.remove('school-visible');
  switches.hidden = true;
  switches.classList.remove('school-terms', 'campus-ui');
  source.panels.forEach(panel => { panel.hidden = false; });
  delete root.dataset.weekReady;
});
</script>

<template>
  <Teleport :to="switches">
    <ElButton v-for="item in source.terms" :key="item.term" text
              :aria-pressed="item === term" @click="selectTerm(item)">{{ item.label }}</ElButton>
  </Teleport>
  <div class="school-view" :class="{ 'school-month': monthly }">
    <div class="school-tools">
      <div role="group" aria-label="切换校历视图" class="school-modes">
        <ElButton text :aria-pressed="!monthly" data-calendar-mode="week" @click="navigate(selected, false)">周历</ElButton>
        <ElButton text :aria-pressed="monthly" data-calendar-mode="month" @click="navigate(selected, true)">月历</ElButton>
      </div>
      <ElButton text data-today :disabled="selected === resetDate" @click="navigate(resetDate)">
        <ElIcon><Calendar /></ElIcon>{{ resetLabel }}
      </ElButton>
    </div>
    <div class="school-switch">
      <ElButton text data-prev :aria-label="monthly ? '上个月' : '上一周'" :disabled="active.previous === null"
                @click="navigate(active.previous)"><ElIcon><ArrowLeft /></ElIcon></ElButton>
      <div class="school-jump">
        <select v-if="monthly" data-jump-month aria-label="跳转到指定月份" :value="active.first"
                @change="navigate(source.moveMonth(selected, Number($event.target.value)))">
          <option v-for="month in source.months" :key="month.stamp" :value="month.stamp">{{ month.label }}</option>
        </select>
        <select v-else data-jump-week aria-label="跳转到指定教学周" :value="current.week"
                @change="navigate(source.jumpWeek(term, Number($event.target.value)))">
          <option v-for="n in term.weeks" :key="n" :value="n">{{ source.weekTitle(term, n) }}</option>
        </select>
        <span role="status" aria-atomic="true"><strong class="ujn-visually-hidden">{{ active.title }}，</strong>{{ active.subtitle }}</span>
      </div>
      <ElButton text data-next :aria-label="monthly ? '下个月' : '下一周'" :disabled="active.next === null"
                @click="navigate(active.next)"><ElIcon><ArrowRight /></ElIcon></ElButton>
    </div>
    <div ref="grid" class="school-dates" role="group" :aria-label="active.title + '，使用方向键切换日期'">
      <div class="school-names" aria-hidden="true">
        <span v-if="monthly">周次</span>
        <span v-for="name in source.weekdays" :key="name">{{ name }}</span>
      </div>
      <ol v-for="row in active.rows" :key="row.start" :aria-label="row.label">
        <li v-if="monthly" class="school-week">
          <button v-if="row.week" type="button" :aria-label="'按周查看' + row.term.label + '第' + row.week + '周'"
                  @click="navigate(row.start, false)">{{ row.week }}</button>
          <span v-else>—</span>
        </li>
        <li v-for="(cell, index) in row.days" :key="index">
          <button v-if="cell" class="date-cell" type="button" :class="{ 'is-exam': cell.exam, 'is-today': cell.stamp === today }"
                  :aria-pressed="selected === cell.stamp" :aria-label="label(cell)" :tabindex="selected === cell.stamp ? 0 : -1"
                  @click="navigate(cell.stamp)" @keydown="keydown">
            <time :datetime="cell.date" :aria-current="cell.stamp === today ? 'date' : undefined">{{ cell.number }}</time>
            <span class="school-dots" aria-hidden="true">
              <i v-if="cell.markers.length && !cell.exam" class="date-school"></i>
              <i v-if="cell.items.length" class="date-saved"></i>
            </span>
          </button>
          <span v-else-if="!monthly" aria-hidden="true">—</span>
        </li>
      </ol>
    </div>
    <div class="school-legend">
      <span v-if="schoolDays"><i class="date-school"></i>校历节点</span>
      <span v-if="exams"><i class="date-exam"></i>集中考试</span>
      <span v-if="active.hasItems"><i class="date-saved"></i>我的日程</span>
    </div>
    <div class="school-info">
      <div class="school-day">
        <div class="school-detail-heading">
          <strong>{{ current.title }}</strong>
          <a data-open-week :href="source.timetable + '#day-' + current.date">当天课表<ElIcon><ArrowRight /></ElIcon></a>
        </div>
        <div v-for="event in current.markers" :key="event.id" class="school-event">
          <i :class="event.id === 'exams' ? 'date-exam' : 'date-school'"></i>
          {{ event.label }}
          <small v-if="event.end !== event.start">{{ source.shortDate(event.start) }}至{{ source.shortDate(event.end) }}</small>
        </div>
        <ul v-if="displayed.length" aria-label="当天的个人日程">
          <li v-for="item in displayed" :key="item.id">
            <div>{{ item.start }} – {{ item.end }}<small>{{ source.kinds[item.kind] }}</small></div>
            <div><strong>{{ item.title }}</strong><small v-if="item.place">{{ item.place }}</small>
              <span v-if="slots.has(item)" class="school-live">{{ slots.get(item).active ? '还剩 ' + slots.get(item).left : slots.get(item).left + '后开始' }}</span>
            </div>
          </li>
        </ul>
        <ElButton v-if="current.items.length > limit" text :aria-expanded="showAll" class="school-more" @click="showAll = !showAll">
          {{ showAll ? '收起日程' : '查看全部 ' + current.items.length + ' 项日程' }}
        </ElButton>
        <div class="school-add">
          <span v-if="!current.items.length">当天未添加日程</span>
          <a :href="source.timetable + '#new-' + current.date" :aria-label="'为' + current.title + '添加日程'">
            <ElIcon><Plus /></ElIcon>添加日程
          </a>
        </div>
        <button v-if="upcoming" type="button" class="school-upcoming" @click="navigate(upcoming.start, true)">
          <span>接下来</span>
          <strong>{{ source.shortDate(upcoming.start) }} {{ upcoming.label }}</strong><ElIcon><ArrowRight /></ElIcon>
        </button>
      </div>
      <ElButton text class="school-export" :loading="busy" data-open-dates aria-haspopup="dialog" @click="download">
        <ElIcon><Download /></ElIcon>{{ error ? '导出失败，点击重试' : '导出 ' + term.label + '校历' }}
      </ElButton>
    </div>
  </div>
</template>

<style>
.ujn-page .school-terms { margin-bottom: .6rem; scroll-margin-top: 3.85rem; }
@media (max-width: 76.234375em) {
  .ujn-page .school-terms { scroll-margin-top: 3.15rem; }
  body:has(.ujn-term.school-visible) button.md-top { visibility: hidden; pointer-events: none; }
}
.ujn-page .school-terms .el-button { margin: 0; padding-block: 0; height: 44px; }
.ujn-term [data-campus-component="SchoolCalendar"] {
  --school-exam: #975012;
  --school-tint: color-mix(in srgb, #ed9827 14%, var(--ujn-surface));
  padding: 0;
  background: var(--ujn-surface);
  border: 1px solid var(--ujn-border);
  container-type: inline-size;
  scroll-margin-top: 4rem;
}
[data-md-color-scheme="slate"] .ujn-term [data-campus-component="SchoolCalendar"] { --school-exam: #ffcd85; }
.school-view {
  text-align: left;
  padding: .8rem 1rem .28rem;
  color: var(--ujn-ink);
  font-variant-numeric: tabular-nums;
}
.ujn-term .school-view a { display: inline-flex; align-items: center; gap: .22rem; min-height: 44px; font-weight: 600; color: var(--ujn-action); }
.school-view :is(.school-tools,.school-switch,.school-detail-heading,.school-add,.school-event,.school-legend,.school-modes) {
  display: flex;
  align-items: center;
  gap: .35rem;
}
.school-tools, .school-detail-heading, .school-switch { justify-content: space-between; }
.school-view .school-modes { padding: .15rem; gap: .1rem; border-radius: var(--ujn-edge); background: var(--ujn-page-bg); }
.school-view .school-modes button.el-button {
  min-height: 38px;
  height: auto;
  padding: .35rem .84rem;
  color: var(--ujn-muted);
}
.school-modes button.el-button[aria-pressed=true] {
  background: var(--ujn-surface);
  box-shadow: 0 1px 5px #14255517;
  color: var(--ujn-action);
}
.ujn-page .school-jump select:not([multiple], [size]) {
  width: fit-content;
  max-width: 100%;
  justify-content: center;
  font-size: .91rem;
  font-weight: 650;
  field-sizing: content;
  border-color: transparent;
  padding-inline: .32rem .45rem;
  color: var(--ujn-head);
}
.school-jump select option { font-size: .78rem; }
.school-switch { text-align: center; margin: .26rem 0 .55rem; }
.school-jump { display: grid; justify-items: center; min-width: 0; }
.school-jump > span { color: var(--ujn-muted); font-size: .68rem; }
.school-view .school-switch button.el-button { width: 44px; height: 44px; background: var(--ujn-page-bg); }
.school-view .school-tools .el-button[data-today] { font-size: .71rem; padding: .35rem .5rem; }
.school-tools .el-button[data-today].is-disabled { opacity: 1; color: var(--ujn-muted); }
.school-tools button[data-today] .el-icon { font-size: .85rem; margin-right: .25rem; }
.school-switch .el-icon { font-size: 1.02rem; color: var(--ujn-head); }
.school-switch .is-disabled .el-icon { color: var(--ujn-muted); }
.school-dates { --school-week: repeat(7, minmax(0, 1fr)); }
.school-month .school-dates { --school-week: minmax(0,.9fr) repeat(7, minmax(0, 1fr)); }
.school-names, .md-typeset .school-dates ol {
  display: grid;
  grid-template-columns: var(--school-week);
  gap: .17rem;
  text-align: center;
  margin: 0;
  padding: 0;
}
.school-names { color: var(--ujn-muted); font-size: .69rem; margin-bottom: .28rem; }
.md-typeset .ujn-term .school-dates ol + ol { margin-top: .16rem; }
.md-typeset .ujn-term .school-dates li { display: grid; align-items: center; padding: 0; min-width: 0; margin: 0; }
.school-dates li.school-week { border-right: 1px solid var(--ujn-border); }
.school-dates li.school-week button { color: var(--ujn-action); font-size: .65rem; font-weight: 600; width: 100%; }
.ujn-term .school-dates .date-cell {
  width: 100%;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: .1rem;
  border-radius: var(--ujn-field);
  padding: .25rem 0 .15rem;
  min-height: 52px;
  font-weight: 550;
  font-size: .85rem;
  color: var(--ujn-head);
  scroll-margin-block: 4rem;
}
.ujn-term .school-dates .date-cell.is-exam { background: var(--school-tint); color: var(--school-exam); }
.school-dates .date-cell.is-today { box-shadow: inset 0 0 0 1.5px var(--ujn-action); }
.ujn-term .school-dates .date-cell[aria-pressed=true] { background: var(--ujn-selected); color: var(--ujn-on-selected); box-shadow: none; }
.ujn-term .school-dates .date-cell[aria-pressed=true]:focus-visible { outline-color: currentColor; outline-offset: -4px; }
.ujn-term .school-dates .date-cell time {
  display: block; width: auto; height: auto; color: inherit; background: none;
  font: inherit; line-height: 1.55;
}
.school-view .school-dots { display: flex; gap: 3px; height: 5px; justify-content: center; }
.school-dates .date-cell[aria-pressed=true] i { background: currentColor; }
.school-view :is(.date-school, .date-saved, .date-exam) { display: inline-block; width: 6px; height: 6px; border-radius: 50%; flex: none; }
.school-view .date-school { background: var(--ujn-teal); }
.school-view .date-saved { background: var(--ujn-action); }
.school-view .date-exam { background: var(--school-exam); }
.school-view .school-legend { flex-wrap: wrap; font-size: .65rem; color: var(--ujn-muted); gap: .05rem .8rem; margin: .16rem 0; }
.school-view .school-legend:empty { min-height: .38rem; }
.school-legend > span { display: flex; align-items: center; gap: .28rem; min-height: 35px; }
.school-view .school-day { padding: .27rem .88rem; background: var(--ujn-page-bg); border-radius: var(--ujn-edge); }
.school-detail-heading strong { color: var(--ujn-head); font-size: .8rem; }
.school-detail-heading a, .school-add a { font-size: .69rem; }
.school-event { padding: 0 0 .32rem; color: var(--ujn-ink); font-size: .7rem; flex-wrap: wrap; }
.school-view .school-day ul { margin: 0; padding: 0; list-style: none; }
.school-view .school-day li {
  display: grid; grid-template-columns: max-content 1fr; gap: .55rem;
  padding: .4rem 0; margin: 0; border-top: 1px solid var(--ujn-border); font-size: .71rem;
}
.school-day li > div:last-child { overflow-wrap: anywhere; }
.school-day li strong { color: var(--ujn-head); }
.school-view .school-day small { display: block; color: var(--ujn-muted); font-size: .64rem; opacity: 1; }
.school-view .school-day .school-live { display: block; color: var(--ujn-teal); font-weight: 550; }
.school-view .school-add { flex-wrap: wrap; justify-content: flex-end; font-size: .68rem; color: var(--ujn-muted); }
.school-add > span { margin-right: auto; }
.ujn-term .school-day .school-upcoming {
  display: flex; align-items: center; gap: .3rem; width: 100%; padding: .4rem 0;
  border-top: 1px solid var(--ujn-border); border-radius: 0; font-size: .68rem; text-align: left;
}
.school-upcoming > span { color: var(--ujn-muted); margin-right: auto; font-weight: 450; white-space: nowrap; }
.school-upcoming strong { font-weight: 600; }
.school-upcoming .el-icon { flex: none; }
.school-view .school-more, .school-view .school-export { width: 100%; min-height: 44px; margin-top: .2rem; font-size: .72rem; }
.school-export .el-icon { font-size: .93rem; margin-right: .25rem; }
@container (min-width: 38rem) {
  .school-view {
    display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
    grid-template-areas: "tools details" "switch details" "dates details" "legend details";
    column-gap: 1.2rem; align-items: start; grid-template-rows: auto auto auto 1fr;
  }
  .school-tools { grid-area: tools; }
  .school-switch { grid-area: switch; }
  .school-dates { grid-area: dates; }
  .school-legend { grid-area: legend; }
  .school-info { grid-area: details; }
}
@container (max-width: 24rem) {
  .school-view { padding: .6rem .52rem .25rem; }
  .ujn-page .school-view .school-jump select { font-size: .82rem; }
  .school-view .school-modes button.el-button { padding-inline: .56rem; }
  .school-view .school-day { padding-inline: .58rem; }
  .school-view .school-legend { column-gap: .58rem; }
  .ujn-term .school-month .date-cell { min-height: 44px; font-size: .77rem; }
  .school-names, .md-typeset .school-dates ol { column-gap: .08rem; }
  .md-typeset .ujn-term .school-dates ol + ol { margin-top: .08rem; }
}
@container (max-width: 16.5rem) {
  .school-view { padding-inline: .36rem; }
  .school-view .school-legend { font-size: .6rem; column-gap: .45rem; }
  .school-view .school-modes button.el-button { padding-inline: .45rem; font-size: .68rem; }
  .ujn-page .school-view .school-jump select { font-size: .72rem; padding-inline: .16rem .3rem; gap: .22rem; }
  .school-detail-heading strong { font-size: .73rem; }
}
@media print {
  .ujn-page .school-terms, .school-view :is(.school-tools,.school-switch button,.school-upcoming,.school-export,.school-more,.school-add,a) {
    display: none !important;
  }
}
</style>
