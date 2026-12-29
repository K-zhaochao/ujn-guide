<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue';
import { ElButton, ElIcon, ElInput } from 'element-plus';
import { Grid, List, Search } from '@element-plus/icons-vue';
import { configureTable, matchRow } from '../tables.js';
import { listen } from '../runtime.js';
import { listMemory } from '../list-memory.js';

const props = defineProps({ source: Object, title: String });
const { table, columns, records, heads } = props.source;
const toolbar = ref(null);
const input = ref(null);
const opener = ref(null);
const article = table.closest('.ujn-page');
const order = [...article.querySelectorAll('table')].indexOf(table);
const prior = listMemory(article, 'reading-' + order, () => ({
  query: query.value, open: filtering.value, view: requestedView.value, group: group.value,
}));
const requestedView = ref(prior?.view || '');
const narrow = ref(article.clientWidth < 680);
const group = ref(prior?.group ?? -1);
const filtering = ref(prior?.open || false);
const query = ref(prior?.query || '');
const view = computed(() => columns.length ? 'grades' : requestedView.value || (narrow.value ? 'list' : 'grid'));
const matches = computed(() => records.filter(record => matchRow(record, query.value, group.value)));
const count = computed(() => (query.value.trim() ? matches.value.length + ' / ' : '共 ') + records.length + ' 条');
const remove = configureTable(props.source, props.title);
let observer;

onMounted(() => {
  if (columns.length || !window.ResizeObserver) return;
  observer = new ResizeObserver(([entry]) => { narrow.value = entry.contentRect.width < 680; });
  observer.observe(toolbar.value);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  remove();
});

watchEffect(() => { table.dataset.tableView = view.value; });
watchEffect(() => {
  const visible = new Set(matches.value);
  for (const record of records) record.row.toggleAttribute('data-cell-away', !visible.has(record));
});
watchEffect(() => {
  if (!columns.length) return;
  for (const cells of [heads, ...records.map(record => record.cells)]) {
    cells.forEach((node, i) => node.toggleAttribute('data-cell-away', group.value >= 0 && Math.floor(i / 2) !== group.value));
  }
});

async function search(open) {
  if (!open) query.value = '';
  filtering.value = open;
  await nextTick();
  if (open) input.value.focus();
  else opener.value.$el.focus();
}

function visit(event) {
  if (event.isComposing || event.keyCode === 229) return;
  const first = matches.value[0]?.row;
  if (!first) return;
  // Firefox 会把同一次回车的 keypress 发给刚获焦的链接。第一次只定位，第二次才打开。
  event.preventDefault();
  const link = first.querySelector('a[href]');
  link?.focus({ preventScroll: true });
  (link || first).scrollIntoView({ block: 'center', inline: 'nearest' });
}

// 原始表内若含有定位标记，站内链接始终可以还原被过滤的行。
function reveal() {
  if (!location.hash) return;
  let id;
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
  const target = document.getElementById(id);
  if (!target || !table.contains(target) || !target.closest('[data-cell-away]')) return;
  query.value = '';
  group.value = -1;
  nextTick(() => target.isConnected && target.scrollIntoView({ block: 'center' }));
}
listen(window, 'hashchange', reveal);
listen(window, 'ujn-fragment', reveal);
</script>

<template>
  <div ref="toolbar" class="table-reader" role="group" :aria-label="title + '表格选项'">
    <div v-if="columns.length" class="table-grades" role="group" aria-label="按记分制查看绩点">
      <ElButton v-for="(name, i) in ['全部', ...columns]" :key="i" text :aria-pressed="group === i - 1"
                @click="group = i - 1">{{ name }}</ElButton>
    </div>
    <template v-else>
      <div class="table-toolbar">
        <span role="status">{{ count }}</span>
        <ElButton ref="opener" text :aria-expanded="filtering" @click="search(!filtering)">
          <ElIcon><Search /></ElIcon>{{ filtering ? '收起' : '筛选' }}
        </ElButton>
        <div class="table-view" role="group" aria-label="阅读方式">
          <ElButton text :aria-pressed="view === 'list'" @click="requestedView = 'list'">
            <ElIcon><List /></ElIcon>列表
          </ElButton>
          <ElButton text :aria-pressed="view === 'grid'" @click="requestedView = 'grid'">
            <ElIcon><Grid /></ElIcon>表格
          </ElButton>
        </div>
      </div>
      <div v-if="filtering" class="table-query">
        <ElInput ref="input" v-model="query" :prefix-icon="Search" size="large" maxlength="80" clearable
                 :aria-label="'筛选' + title" placeholder="搜表内文字，空格分隔多个关键词"
                 @keydown.esc.stop="search(false)" @keydown.enter="visit" />
        <p v-if="!matches.length">没有符合条件的行。<ElButton type="primary" text @click="query = ''; input.focus()">清空筛选</ElButton></p>
      </div>
    </template>
  </div>
</template>

<style>
.table-reader {
  container-type: inline-size;
  margin-block: .85rem 0;
  font: 500 .7rem/1.5 var(--ujn-ui-font);
  color: var(--ujn-muted);
}
.ujn-page [data-campus-component="TableReader"] { scroll-margin-block: 4rem; }
.ujn-page [data-campus-component="TableReader"] + .md-typeset__scrollwrap { margin-top: .44rem; }
.table-reader .table-toolbar, .table-grades, .table-view { display: flex; align-items: center; gap: .15rem; }
.table-grades, .table-view { padding: .16rem; border-radius: var(--ujn-edge); background: color-mix(in srgb,var(--ujn-muted) 9%, transparent); }
.table-grades .el-button { flex: 1; }
.table-toolbar > span { margin-right: auto; }
.table-reader .el-button { font-size: .7rem; padding-inline: .6rem; color: var(--ujn-muted); }
.table-reader .el-button .el-icon { margin-right: .2rem; font-size: .82rem; }
.table-reader .el-button:is([aria-pressed=true],[aria-expanded=true]) {
  background: var(--ujn-surface);
  color: var(--ujn-action);
  box-shadow: 0 1px 5px #14375f15;
}
.table-reader .el-button:hover { color: var(--ujn-action); background: var(--ujn-soft); }
.table-query { margin-top: .35rem; }
.table-query .el-input__wrapper { background: var(--ujn-surface); }
.table-query .el-input input.el-input__inner { scroll-margin-block: 5rem; }
.ujn-page .table-query p { margin-block: .4rem; }
.table-query p .el-button { color: var(--ujn-action); }
@container (max-width: 19rem) {
  .table-reader .el-button { padding-inline: .32rem; }
  .table-query .el-input input.el-input__inner::placeholder { font-size: .67rem; }
}
@container (max-width: 16rem) {
  .table-reader .table-view .el-icon { display: none; }
  .table-reader .table-view .el-button { min-width: 2.2rem; }
}

@media screen {
  .ujn-page table[data-table-view] [data-cell-away] { display: none; }
  .ujn-page table[data-table-view="grades"]:not([class]) :is(th,td) {
    padding-inline: .23rem;
    min-width: 0;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .ujn-page table[data-table-view="grades"]:not([class]) :is(th,td):nth-child(odd):not(:first-child) {
    border-left: 1px solid var(--ujn-border);
  }
  .ujn-page table[data-table-view="grades"]:not([class]) td:nth-child(even) {
    color: var(--ujn-head);
    font-weight: 650;
  }
  .ujn-page table[data-table-view="grades"]:not([class]) th {
    white-space: normal;
    text-wrap: balance;
  }
  .ujn-page table[data-table-view="grades"]:not([class]) th:nth-child(odd) { white-space: nowrap; }
  .ujn-page table[data-table-view="list"] td[data-continued]::after,
  .ujn-page table[data-table-view="grid"]:has(tr[data-cell-away]) td[data-continued]::after {
    content: attr(data-continued);
  }
  .ujn-page table[data-table-view="list"]:not([class]) {
    display: block;
    border: 0;
    border-radius: 0;
    background: none;
    overflow: visible;
  }
  .ujn-page table[data-table-view="list"] thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .ujn-page table[data-table-view="list"] tbody { display: grid; grid-template-columns: minmax(0,1fr); gap: .55rem; }
  .ujn-page table[data-table-view="list"]:not([class]) tbody tr:not([data-cell-away]) {
    display: flex;
    flex-direction: column;
    padding: .35rem .78rem;
    background: var(--ujn-surface);
    border: 1px solid var(--ujn-border);
    border-radius: var(--ujn-edge);
    box-shadow: none;
    overflow-wrap: anywhere;
  }
  .ujn-page table[data-table-view="list"]:not([class]) td[data-cell-label] {
    --label-width: 6.1rem;
    display: flow-root;
    padding: .32rem 0 .32rem var(--label-width);
    border: none;
    text-align: left;
    line-height: 1.68;
    color: var(--ujn-ink);
    min-width: 0;
    white-space: normal;
  }
  .ujn-page table[data-table-view="list"] td[data-cell-label]:not([data-row-title])::before {
    content: attr(data-cell-label);
    content: attr(data-cell-label) / "";
    float: left;
    width: calc(var(--label-width) - .55rem);
    margin-left: calc(0rem - var(--label-width));
    color: var(--ujn-muted);
    font: 500 .93em/1.8 var(--ujn-ui-font);
  }
  .ujn-page table[data-table-view="list"]:not([class]) td[data-row-title] {
    order: -1;
    margin-bottom: .18rem;
    padding: .32rem 0 .48rem;
    border-bottom: 1px solid var(--ujn-border);
    color: var(--ujn-head);
    font: 650 1.09em/1.6 var(--ujn-ui-font);
  }
  .ujn-page table[data-table-view="list"] td a {
    display: inline-block;
    min-height: 27px;
    scroll-margin-block: 5rem;
    text-decoration: underline;
    text-underline-offset: .19em;
  }
  /* 小屏并排核对两档分数，完整表格和打印仍使用同一份原始数据。 */
  .ujn-page table[data-recommendation][data-table-view="list"]:not([class]) tbody tr:not([data-cell-away]) {
    display: grid;
    grid-template-columns: 40% 30% 30%;
    align-items: stretch;
  }
  .ujn-page table[data-recommendation][data-table-view="list"]:not([class]) td[data-cell-label] {
    padding-inline: 0;
    font-variant-numeric: tabular-nums;
  }
  .ujn-page table[data-recommendation][data-table-view="list"] td[data-cell-label]:not([data-row-title])::before {
    float: none;
    display: block;
    width: auto;
    margin: 0;
    font-size: .84em;
  }
  .ujn-page table[data-recommendation][data-table-view="list"]:not([class]) td[data-row-title] {
    grid-column: 1 / -1;
    grid-row: 1;
    padding-right: 2.6rem;
  }
  .ujn-page table[data-recommendation][data-table-view="list"]:not([class]) td:first-child {
    grid-column: 3;
    grid-row: 1;
    color: var(--ujn-muted);
    font-size: .9em;
    text-align: right;
  }
  .ujn-page table[data-recommendation][data-table-view="list"] td[data-cell-label]:first-child::before { display: inline; margin-right: .2em; }
  .ujn-page table[data-recommendation][data-table-view="list"]:not([class]) td:nth-child(n+4) {
    color: var(--ujn-action);
    font-weight: 650;
    text-align: center;
  }
}
@media screen and (max-width: 600px) {
  .ujn-page table[data-table-view="list"]:not([class]) td[data-cell-label] { --label-width: min(5.55rem, 33vw); }
  .ujn-page table[data-table-view="grades"]:has(th:nth-child(6):not([data-cell-away])) :is(th,td) {
    padding-inline: .08rem;
  }
  .ujn-page table[data-table-view="grades"]:has(th:nth-child(6):not([data-cell-away])) td {
    white-space: nowrap;
    font-size: min(1em, 5.2vw);
  }
}
@media print {
  [data-campus-component="TableReader"] { display: none; }
}
</style>
