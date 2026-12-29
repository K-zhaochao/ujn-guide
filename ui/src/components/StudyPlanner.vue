<script setup>
import { computed, nextTick, ref, shallowRef } from 'vue';
import { ElButton } from 'element-plus';
import { ArrowLeft, ArrowRight } from '@element-plus/icons-vue';
import { listen } from '../runtime.js';

const props = defineProps({ api: Object, source: Object });
const { api, source } = props;
const { root, clock, shortDate, durationLabel, range, weekdayText } = api;
const get = key => root.querySelector('[data-study-' + key + ']');
const { reserve, reminder } = source;
const durations = source.duration.options;
const walks = source.walk.options;
const duration = ref(source.duration.value);
const walk = ref(source.walk.value);
const campus = ref(api.currentCampus());
const status = ref('');
const receipt = shallowRef(null);
const plan = shallowRef(null);
const start = ref();
const selection = computed(() => plan.value.times.indexOf(start.value));
const place = computed(() => api.placeName(campus.value));
const date = computed(() => plan.value.date);
const available = computed(() => plan.value.times.length > 0);
const reserved = computed(() => api.reservedAt(date.value, plan.value.today, start.value));
const days = computed(() => plan.value.week.map(({ date, gaps }, index) => {
  const [year, month, day] = api.iso(date).split('-');
  const label = ['今天', '明天'][index] || weekdayText(date);
  const number = index && +day !== 1 ? day.replace(/^0/, '') : +month + '/' + +day;
  return { date, label, number, free: !!gaps.length,
    title: label + number + '，' + year + '年' + shortDate(date) + '，' + gaps.length + ' 段可用空档' };
}));
const options = () => ({ duration: duration.value, walk: walk.value, now: Date.now() });

function refresh(selected, previous) {
  plan.value = api.agenda(options(), campus.value, selected, previous);
  if (!receipt.value) start.value = plan.value.choice;
  api.tick();
}
function edit(selected = date.value, previous = start.value) {
  status.value = '';
  receipt.value = null;
  refresh(selected, previous);
}
function changeDay(value) {
  edit(value, null);
}
function changeCampus(value) {
  if (campus.value === value) return;
  campus.value = value;
  edit();
}
function pickCampus(value) {
  changeCampus(value);
  history.replaceState(history.state, '', '#' + value);
}
function moved() {
  status.value = '课表或当前时间有变化，原时段已不可用。请重新选择开始时间。';
  start.value = undefined;
}
async function focusChoice() {
  await nextTick();
  (get('start') || get('days')?.querySelector('[aria-pressed=true]'))?.focus();
}
function reveal(node) {
  if (!node) return;
  const box = node.getBoundingClientRect();
  if (box.top < 65 || box.bottom > window.innerHeight - 70) node.scrollIntoView?.({ block: 'center' });
}
async function pick(value, show = false) {
  if (value == null) return;
  if (receipt.value) {
    edit(date.value, value);
    await focusChoice();
  } else {
    start.value = value;
    status.value = '';
    await nextTick();
  }
  if (show) reveal(get('choice'));
}
async function save() {
  if (receipt.value || start.value == null || !available.value) return;
  const result = api.addStudy(options(), date.value, start.value, campus.value);
  if (result.conflict) {
    edit();
    moved();
    return;
  }
  if (result.error) {
    status.value = result.error;
    return;
  }
  status.value = '';
  receipt.value = result;
  refresh(date.value, start.value);
  await nextTick();
  get('result-heading')?.focus({ preventScroll: true });
  reveal(get('result'));
}
function resume(undo) {
  if (!receipt.value) return;
  const message = undo ? api.removeStudy(receipt.value) : '';
  edit();
  status.value = message;
  focusChoice();
}
function anotherDay() {
  changeDay(plan.value.next.date);
  nextTick(() => get('add')?.focus());
}
listen(root, 'studylocation', () => changeCampus(api.currentCampus()));
listen(root, 'studychange', () => {
  if (receipt.value && api.changed(receipt.value, date.value)) {
    edit();
    status.value = '日程已更新，请在课表中核对。';
    return;
  }
  const previous = { date: date.value, start: start.value, available: available.value };
  const slot = [...get('gaps').children].indexOf(document.activeElement);
  refresh(previous.date, previous.start);
  if (!receipt.value && previous.available && (previous.start == null ||
      previous.start !== start.value || previous.date !== date.value)) moved();
  if (slot !== -1) nextTick(() => {
    const target = get('gaps')?.children[slot] || get('days')?.querySelector('[aria-pressed=true]');
    target?.focus({ preventScroll: true });
  });
});
refresh();
</script>

<template>
  <template v-if="plan">
    <div class="study-head">
      <div class="study-campus" role="group" aria-label="选择图书馆">
        <button v-for="(name, id) in api.campuses" :id="id" :key="id" type="button"
                :data-study-campus="id" :aria-pressed="campus === id" @click="pickCampus(id)">{{ name }}</button>
      </div>
      <a :href="'../../site-guide/map/#' + campus + '-library'" data-study-map>
        <svg class="ujn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="2.8"/></svg>
        图书馆位置
      </a>
    </div>
    <div class="study-days" role="group" aria-label="未来七天，按北京时间" data-study-days>
      <button v-for="item in days" :key="item.date" type="button" :class="{ 'has-time': item.free }"
              :aria-label="item.title" :aria-pressed="date === item.date" @click="changeDay(item.date)">
        <span>{{ item.label }}</span>
        <strong>{{ item.number }}</strong>
        <i aria-hidden="true"></i>
      </button>
    </div>
    <div class="study-grid">
      <section class="study-options" aria-label="筛选可用时间">
        <div class="study-query">
          <label>自习时长
            <select v-model="duration" aria-label="自习时长" data-study-duration @change="edit()">
              <option v-for="item in durations" :key="item.value" :value="item.value">{{ item.label }}</option>
            </select>
          </label>
          <label>单程预留
            <select v-model="walk" aria-label="单程预留" data-study-walk @change="edit()">
              <option v-for="item in walks" :key="item.value" :value="item.value">{{ item.label }}</option>
            </select>
          </label>
        </div>
        <div class="study-caption">
          <h2 data-study-date>{{ shortDate(date) }} {{ weekdayText(date) }}</h2>
          <span data-study-amount>{{ plan.day.gaps.length }} 段空档</span>
        </div>
        <div class="study-track" data-study-track aria-hidden="true">
          <span v-for="[from, until] in plan.day.gaps" :key="from"
                :style="{ left: api.percent(from - api.opens), width: api.percent(until - from) }"></span>
          <b v-if="!receipt && start != null"
             :style="{ left: api.percent(start - api.opens), width: api.percent(duration) }"></b>
        </div>
        <div class="study-scale" aria-hidden="true"><span>07:00</span><span>12:00</span><span>17:00</span><span>22:00</span></div>
        <div class="study-key"><span>可安排</span><span>日程、预留或不可用</span><span v-if="!receipt && start != null">已选</span></div>
        <div data-study-gaps class="study-gaps" role="group" aria-label="连续空档">
          <button v-for="[from, until] in plan.day.gaps" :key="from" type="button" @click="pick(from, true)"
                  :aria-pressed="!receipt && start >= from && start < until"
                  :aria-label="range(from, until) + durationLabel(until - from) + '，选择 ' + clock(from) + ' 开始'">
            <strong>{{ range(from, until) }}</strong><span>{{ durationLabel(until - from) }}</span>
          </button>
        </div>
        <p class="study-note" data-study-summary>{{ plan.summary }}</p>
        <p v-if="plan.special" class="study-note" data-study-special>{{ plan.special }}</p>
        <a class="study-timetable" :href="api.dayLink(date)" data-study-plan>查看当天课表</a>
      </section>
      <section class="study-choose" aria-label="安排一次自习">
        <div v-if="receipt" class="study-receipt" data-study-result>
          <h2 data-study-result-heading tabindex="-1">{{ receipt.saved ? '已加入课表' : '已临时加入当前标签页' }}</h2>
          <strong data-study-result-time>{{ shortDate(date) }} · {{ receipt.entry.place }} · {{ receipt.entry.start }}–{{ receipt.entry.end }}</strong>
          <p data-study-result-tip>尚未预约座位。{{ reserved }}</p>
          <a class="study-save" data-study-open :href="api.dayLink(date)">在课表中查看</a>
          <a class="study-reserve" :href="reserve" target="_blank" rel="noopener noreferrer">去学校约座 ↗</a>
          <div class="study-actions">
            <ElButton text data-study-again @click="resume(false)">再排一次</ElButton>
            <ElButton text data-study-undo @click="resume(true)">撤销添加</ElButton>
          </div>
        </div>
        <div v-else-if="available" class="study-choice" data-study-choice>
          <div class="study-summary">
            <span class="study-kicker" data-study-target>{{ shortDate(date) }} · {{ place }}</span>
            <strong data-study-clock aria-live="polite">{{ start == null ? '选择新时间' : range(start, start + duration) }}</strong>
          </div>
          <div class="study-parts" data-study-parts role="group" aria-label="快速选择开始时间">
            <button v-for="(part, i) in api.periods" :key="part.label" type="button" :disabled="plan.suggested[i] == null"
                    :aria-pressed="start >= part.from && start < part.until" @click="pick(plan.suggested[i], true)">{{ part.label }}</button>
          </div>
          <div class="study-start-row">
            <label for="study-time">开始时间</label>
            <ElButton :icon="ArrowLeft" :disabled="selection <= 0" aria-label="上一个可选时间" @click="pick(plan.times[selection - 1])" />
            <select id="study-time" :value="start ?? ''" aria-label="开始时间" data-study-start @change="pick(+$event.target.value)">
              <option v-if="start == null" value="" disabled>重新选择</option>
              <option v-for="time in plan.times" :key="time" :value="time">{{ clock(time) }}</option>
            </select>
            <ElButton :icon="ArrowRight" :disabled="selection + 1 >= plan.times.length" aria-label="下一个可选时间"
                      @click="pick(plan.times[selection + 1])" />
          </div>
          <p v-if="start != null" class="study-note" data-study-arrive>{{ reserved }}</p>
          <ElButton class="study-save" type="primary" data-study-add :disabled="start == null" @click="save">加入我的课表</ElButton>
          <p class="study-note">{{ reminder }}</p>
        </div>
        <div v-else class="study-empty" data-study-empty>
          <h2>这个时长暂时排不下</h2>
          <p data-study-reason>当天没有连续 {{ durationLabel(duration) }} 的可用时间。可以缩短时长或换一天。</p>
          <ElButton v-if="plan.next" class="study-save" type="primary" data-study-next @click="anotherDay">
            查看 {{ shortDate(plan.next.date) }} 的空档
          </ElButton>
        </div>
        <p class="study-note" data-study-status role="status" aria-atomic="true">{{ status }}</p>
      </section>
    </div>
  </template>
</template>

<style>
.study .study-days button { background: transparent; border-radius: var(--ujn-field); }
.study-days .has-time[aria-pressed="false"] i { height: 3px; width: .6rem; border-radius: 4px; }
.study .study-track b {
  position: absolute;
  top: 0;
  height: 100%;
  border-inline: 1.5px solid white;
  background: repeating-linear-gradient(120deg, var(--ujn-brand) 0 4px, #ffffff77 4px 6px), var(--ujn-brand);
}
.study .study-key { flex-wrap: wrap; gap: .28rem .7rem; }
.study .study-key span:nth-child(3)::before {
  background: repeating-linear-gradient(120deg, var(--ujn-brand) 0 4px, #ffffff77 4px 6px), var(--ujn-brand);
}
.study-start-row { display: grid; grid-template-columns: auto 44px minmax(0,1fr) 44px; align-items: center; gap: .38rem; }
.study-start-row .el-button { min-width: 44px; height: 44px; color: var(--ujn-action); border-radius: var(--ujn-field); }
.study-start-row .el-button.is-disabled { opacity: .55; }
.study-start-row select { width: 100%; height: 44px; text-align: center; text-align-last: center; font-variant-numeric: tabular-nums; }
.study .study-actions .el-button { background: transparent; font-size: .74rem; }
@container (max-width: 16.5rem) {
  .study-start-row { grid-template-columns: 44px minmax(0,1fr) 44px; }
  .study-start-row label { grid-column: 1/-1; }
}
</style>
