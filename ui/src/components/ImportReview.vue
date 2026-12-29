<script setup>
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import { normalize } from '../runtime.js';

const { data } = defineProps({ data: Object });
const size = 24;
const limit = ref(size);
const list = ref(null);
const bar = ref(null);
const search = ref('');
const onlyConflicts = ref(false);
const selection = shallowRef(data.initial);
const beforeSkip = shallowRef(null);
const checked = computed(() => new Map(selection.value.map(({ item, conflict }) => [item.id, conflict])));
const conflicts = computed(() => selection.value.filter(row => row.conflict).length);
const options = data.options.map(({ item, kind, when }) => ({
  item, kind, when, words: normalize([item.title, item.place, item.teacher, kind, when, item.start, item.end].join(' ')),
}));
const matches = computed(() => {
  const words = normalize(search.value).split(/\s+/);
  return options.filter(({ item, words: text }) => (!onlyConflicts.value || checked.value.get(item.id))
    && words.every(word => text.includes(word)));
});
const filterActive = computed(() => onlyConflicts.value || normalize(search.value).length > 0);
const selectMatches = computed(() => matches.value.some(({ item }) => !checked.value.has(item.id)));
const shown = computed(() => matches.value.slice(0, limit.value));
watch([search, onlyConflicts], () => { limit.value = size; });

function toggle(items, active, index) {
  const ids = new Set(checked.value.keys());
  for (const { item } of items) {
    if (active) ids.add(item.id);
    else ids.delete(item.id);
  }
  beforeSkip.value = null;
  selection.value = data.choose(options.filter(({ item }) => ids.has(item.id)).map(row => row.item));
  if (onlyConflicts.value) {
    if (!conflicts.value) onlyConflicts.value = false;
    focusRow(index);
  }
}
function skip() {
  beforeSkip.value = selection.value;
  selection.value = data.choose(selection.value.map(row => row.item), true);
  clear();
  focusRow();
}
function undo() {
  selection.value = data.choose(beforeSkip.value.map(row => row.item));
  beforeSkip.value = null;
  clear();
  focusRow();
}
function clear() {
  search.value = '';
  onlyConflicts.value = false;
}
function locate(event) {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  focusRow(0);
}
async function focusRow(index) {
  await nextTick();
  const fields = list.value?.querySelectorAll('input');
  const target = fields?.[Math.min(index ?? -1, fields.length - 1)] || bar.value;
  target?.focus({ preventScroll: true });
  target?.scrollIntoView?.({ block: 'nearest' });
}
function nextPage() {
  const index = limit.value;
  limit.value += size;
  focusRow(index);
}
</script>

<template>
  <div class="import-review">
    <div ref="bar" class="import-summary" tabindex="-1" role="status" aria-live="polite">
      <strong data-import-count>已选 {{ selection.length }} / {{ options.length }} 项</strong>
      <span v-if="data.skipped">已跳过 {{ data.skipped }} 项重复记录</span>
      <p class="plan-meta" data-import-info>
        <strong v-if="conflicts" class="plan-conflict">{{ conflicts }} 项时间重叠，请核对。</strong>
        <template v-else-if="beforeSkip">已跳过 {{ beforeSkip.length - selection.length }} 项重叠日程。</template>
        <template v-else-if="!selection.length">请至少勾选一项。</template>
        <template v-else>未发现时间冲突。</template>
        已存在的日程保留本机版本。
      </p>
    </div>
    <div v-if="conflicts || beforeSkip" class="import-resolve">
      <template v-if="conflicts">
        <ElButton text data-import-conflicts :aria-pressed="onlyConflicts" @click="onlyConflicts = !onlyConflicts">
          {{ onlyConflicts ? '全部日程' : '只看重叠' }}
        </ElButton>
        <ElButton text data-skip-overlaps @click="skip">跳过重叠项</ElButton>
        <p>按表格顺序保留已选项，遇到重叠时优先保留本机日程和靠前的课程。</p>
      </template>
      <ElButton v-else text data-import-undo @click="undo">撤销跳过</ElButton>
    </div>
    <ElInput v-if="options.length > 4" v-model="search" :prefix-icon="Search" clearable aria-label="筛选导入日程"
             placeholder="搜课程、地点或星期" maxlength="70" autocomplete="off" @keydown.enter="locate" />
    <div v-if="filterActive || options.length > 4" class="import-matches">
      <span role="status">{{ filterActive ? '匹配 ' + matches.length + ' 项' : '导入明细' }}</span>
      <ElButton v-if="matches.length" text data-import-select @click="toggle(matches, selectMatches)">
        {{ filterActive ? (selectMatches ? '选中匹配项' : '取消匹配项') : (selectMatches ? '全选' : '取消全选') }}
      </ElButton>
      <ElButton v-if="filterActive" text data-import-reset @click="clear">清空筛选</ElButton>
    </div>
    <p v-if="filterActive" class="plan-meta">筛选只影响显示，隐藏的勾选项仍会导入。</p>
    <ol ref="list" data-import-rows>
      <li v-for="(row, index) in shown" :key="row.item.id" :class="{ 'has-conflict': checked.get(row.item.id) }">
        <label>
          <input type="checkbox" :checked="checked.has(row.item.id)" @change="toggle([row], $event.target.checked, index)" />
          <strong>{{ row.item.title }}</strong>
          <span>{{ row.kind }} · {{ row.item.start }}–{{ row.item.end }}<template v-if="row.item.place"> · {{ row.item.place }}</template><template v-if="row.item.teacher"> · {{ row.item.teacher }}</template></span>
          <span>{{ row.when }}</span>
          <span v-if="checked.get(row.item.id)" class="plan-conflict">{{ checked.get(row.item.id) }}</span>
        </label>
      </li>
    </ol>
    <ElButton v-if="matches.length > limit" text data-import-more @click="nextPage">
      继续查看（还有 {{ matches.length - limit }} 项）
    </ElButton>
  </div>
</template>

<style scoped>
.import-review { display: grid; grid-template-columns: minmax(0, 1fr); gap: .3rem; min-width: 0; }
.import-review .import-summary { display: flex; align-items: center; flex-wrap: wrap; gap: .2rem .5rem; scroll-margin-block: 4rem; }
.import-summary > strong { font-size: .87rem; }
.import-summary span, .import-matches, .import-resolve p { color: var(--ujn-muted); font-size: .67rem; }
.import-review :is(.import-summary, .import-resolve) p, .import-review p.plan-meta { flex: 0 0 100%; margin: 0; line-height: 1.6; }
.import-review :is(.import-matches, .import-resolve) { display: flex; align-items: center; flex-wrap: wrap; gap: .2rem; }
.import-matches > span { margin-right: auto; }
.import-review .el-button.is-text { font: 600 .69rem/1.4 var(--ujn-ui-font); color: var(--ujn-action); padding-inline: .45rem; }
.import-resolve .el-button.is-text { background: var(--ujn-soft); flex: 1; }
.import-resolve .el-button.is-text[aria-pressed=true] { color: var(--ujn-on-selected); background: var(--ujn-selected); }
.import-review .el-input { margin-top: .26rem; }
.import-review :deep(.el-input input) { border: 0; padding: 0; background: transparent; scroll-margin-block: 4rem; }
.import-review [data-import-rows] li { padding: 0; margin-top: .35rem; }
.import-review [data-import-rows] li:has(input:not(:checked)) { background: var(--ujn-surface); box-shadow: inset 0 0 0 1px var(--ujn-border); }
.import-review [data-import-rows] .has-conflict { box-shadow: inset 3px 0 var(--plan-danger); }
.import-review li label { grid-template-columns: auto minmax(0, 1fr); cursor: pointer; gap: .14rem .46rem; padding: .53rem .56rem; }
.import-review li :is(strong, span) { grid-column: 2; line-height: 1.55; text-wrap: pretty; }
.import-review li strong { font-size: .77rem; }
.import-review li span { font-weight: 400; }
.import-review li input {
  grid-row: 1 / 4;
  flex: none;
  width: 1rem;
  height: 1rem;
  min-height: 0;
  padding: 0;
  margin: .08rem 0 0;
  appearance: auto;
  accent-color: var(--ujn-action);
  scroll-margin: 4rem 0 9rem;
}
.import-review li:focus-within { outline: 2px solid var(--ujn-action); }
.import-review li .plan-conflict { color: var(--plan-danger); }
</style>
