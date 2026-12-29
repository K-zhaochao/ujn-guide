<script setup>
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search } from '@element-plus/icons-vue';

const { api, data } = defineProps({ api: Object, data: Object });
const term = ref('');
const selector = ref(null);
const filters = ref(null);
const issueOnly = ref(false);
const confirmed = ref(false);
const query = ref('');
const order = ref('source');
const undo = shallowRef([]);
const courses = computed(() => term.value ? data.groups.get(term.value) : data.rows);
const summary = computed(() => api.status(courses.value, confirmed.value));
const semesters = computed(() => Array.from(data.groups, ([label, items]) => ({
  label, ...api.gradeSummary(items),
})));
const descriptions = new Map(data.rows.map(item => [item.number, {
  details: api.courseDetails(item), points: api.coursePoints(item), keyword: api.normalize(item.title + item.code),
}]));
const sort = {
  check: (a, b) => Number(b.flagged) - Number(a.flagged),
  points: (a, b) => (a.issue ? Infinity : a.points) - (b.issue ? Infinity : b.points),
  credit: (a, b) => (b.credit || 0) - (a.credit || 0),
};
const shown = computed(() => {
  const keyword = api.normalize(query.value);
  const result = courses.value.filter(item => (!issueOnly.value || item.flagged) &&
    descriptions.get(item.number).keyword.includes(keyword));
  return order.value === 'source' ? result : result.sort(sort[order.value]);
});
const normal = computed(() => shown.value.filter(item => !item.flagged));
const selectAll = computed(() => normal.value.some(item => !item.selected));
const filtering = computed(() => issueOnly.value || api.normalize(query.value));
function resetFilter() {
  issueOnly.value = false;
  query.value = '';
}
async function focusMatches() {
  await nextTick();
  const bar = filters.value;
  const dialog = bar?.closest('dialog');
  if (!dialog) return;
  const edge = dialog.querySelector('.grade-apply').getBoundingClientRect().top;
  const available = edge - bar.getBoundingClientRect().bottom;
  if (available < 265) bar.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}
function toggleIssues() {
  issueOnly.value = !issueOnly.value;
  focusMatches();
}
function choose(value) {
  term.value = value;
  confirmed.value = false;
  undo.value = [];
  resetFilter();
}
function bulk() {
  const selected = selectAll.value;
  undo.value = normal.value.filter(item => item.selected !== selected).map(item => ({ item, selected: item.selected }));
  for (const entry of undo.value) entry.item.selected = selected;
}
function restore() {
  for (const previous of undo.value) previous.item.selected = previous.selected;
  undo.value = [];
}
function update(item, checked) {
  item.selected = checked;
  if (item.flagged) confirmed.value = false;
  undo.value = [];
}
onMounted(() => selector.value.focus({ preventScroll: true }));
</script>

<template>
  <div class="grade-dashboard">
    <div class="grade-line">
      <label for="grade-scope">计入范围</label>
      <ElButton text data-grade-back @click="api.back">重选数据</ElButton>
    </div>
    <select id="grade-scope" aria-label="计入范围" data-grade-scope :value="term" ref="selector" @change="choose($event.target.value)">
      <option value="">全部学期</option>
      <option v-for="name in data.groups.keys()" :key="name" :value="name">{{ name }}</option>
    </select>
    <div class="grade-metrics" role="status" aria-atomic="true">
      <div>平均绩点<strong data-grade-gpa>{{ summary.display?.toFixed(2) ?? '—' }}</strong></div>
      <div>计入学分<strong data-grade-credits>{{ summary.credits }}</strong></div>
      <div>选中课程<strong data-grade-count>{{ summary.count }} / {{ courses.length }}</strong></div>
    </div>
    <details v-if="data.groups.size > 1" class="grade-chart" data-grade-chart>
      <summary>各学期加权绩点</summary>
      <div data-grade-bars>
        <button v-for="item in semesters" :key="item.label" type="button" class="grade-bar"
                :aria-pressed="term === item.label" @click="choose(term === item.label ? '' : item.label)">
          <span>{{ item.label }}</span><span><i :style="{ width: (item.gpa || 0) * 20 + '%' }"></i></span>
          <b>{{ item.display?.toFixed(2) ?? '—' }}</b>
        </button>
      </div>
      <p>各行根据该学期已勾选的课程计算，满分为 5。点击学期切换计入范围。</p>
    </details>
    <div data-grade-warning class="grade-warning" :hidden="!summary.message">
      <p data-grade-message>{{ summary.message }}</p>
    </div>
    <div ref="filters" class="grade-line grade-filters">
      <strong>勾选计入的课程</strong>
      <ElButton v-show="summary.flagged" text data-grade-flag :aria-pressed="issueOnly" @click="toggleIssues">只看待核对</ElButton>
    </div>
    <div class="grade-find">
      <ElInput v-model="query" :prefix-icon="Search" data-grade-query aria-label="在明细中查课程或代码" type="search"
               autocomplete="off" spellcheck="false" maxlength="120" placeholder="课程或代码" clearable
               enterkeyhint="search" @keydown.enter="!$event.isComposing && focusMatches()" />
      <select v-model="order" data-grade-order aria-label="课程排序">
        <option value="source">原顺序</option>
        <option value="check">待核对优先</option>
        <option value="points">绩点升序</option>
        <option value="credit">学分降序</option>
      </select>
    </div>
    <p v-if="filtering" data-grade-visible role="status">
      {{ shown.length ? '显示 ' + shown.length + ' 门，隐藏的勾选项仍参与计算。' : '没有匹配的课程。下方汇总未改动。' }}
    </p>
    <div v-if="normal.length || undo.length || filtering" class="grade-bulk">
      <ElButton v-if="normal.length" text data-grade-bulk @click="bulk">
        {{ selectAll ? '全选' : '取消勾选' }}当前 {{ normal.length }} 门常规课
      </ElButton>
      <ElButton v-if="undo.length" text data-grade-undo @click="restore">撤销</ElButton>
      <ElButton v-if="filtering" text @click="resetFilter">清空筛选</ElButton>
    </div>
  </div>
  <div class="grade-rows" data-grade-rows role="group" aria-label="成绩单明细">
    <label v-for="item in shown" :key="item.number" class="grade-course">
      <input type="checkbox" :checked="item.selected" :disabled="!!item.issue" @change="update(item, $event.target.checked)">
      <span>
        <strong>{{ item.title }}</strong>
        <small v-if="descriptions.get(item.number).details" :class="{ 'grade-note': item.flagged }">
          {{ descriptions.get(item.number).details }}
        </small>
      </span>
      <b>{{ descriptions.get(item.number).points }}</b>
    </label>
  </div>
  <footer class="grade-apply">
    <label :hidden="!summary.flagged"><input type="checkbox" v-model="confirmed" data-grade-confirm>我已核对待确认课程的计入范围</label>
    <div><small>带入 GPA</small><strong data-grade-result>{{ summary.gpa?.toFixed(4) ?? '—' }}</strong></div>
    <ElButton type="primary" class="grade-primary" data-grade-apply :disabled="summary.disabled"
              @click="api.accept(term, confirmed)">{{ api.applyText }}</ElButton>
  </footer>
</template>

<style scoped>
.grade-find { display: grid; grid-template-columns: minmax(0, 1fr) 6rem; gap: .44rem; }
.grade-filters { scroll-margin-top: 3.2rem; }
.ujn-page .grade-dialog .grade-find select:not([multiple], [size]) {
  padding-inline: .4rem .58rem; gap: .25rem; white-space: nowrap; font-size: 16px;
}
.grade-find :deep(.el-input input.el-input__inner) { border: none; min-height: 0; padding: 0; outline: none; background: none; }
.grade-dashboard .el-button.is-text { padding-inline: .34rem; }
.grade-dashboard [data-grade-back] { padding-right: 0; }
.grade-bulk { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem; }
.grade-bulk :is(.el-button.is-text, .el-button.is-text:enabled) { font-size: .68rem; font-weight: 550; padding-inline: .18rem; }
.grade-dashboard button.grade-bar {
  width: 100%; padding-inline: .4rem; margin: .15rem 0; text-align: left; border-radius: var(--ujn-field);
  font-size: .72rem; background: var(--ujn-page-bg); color: var(--ujn-ink);
}
.grade-dashboard .grade-bar[aria-pressed=true] { box-shadow: inset 0 0 0 1.5px var(--ujn-action); }
.grade-dashboard .grade-bar span:first-child { min-width: 0; }
.grade-dashboard .grade-bar i { background: var(--ujn-teal); }
.grade-rows { padding-top: 0; }
.grade-rows .grade-course { min-height: 54px; }
.grade-apply .el-button:disabled { color: var(--ujn-muted); background: var(--ujn-page-bg); border-color: var(--ujn-border); }
@media(max-width: 370px) {
  .grade-find { gap: .32rem; }
  .grade-find :deep(.el-input__prefix) { display: none; }
}
</style>
