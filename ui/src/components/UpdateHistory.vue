<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import { normalize } from '../runtime.js';
import { listMemory } from '../list-memory.js';

const { host, list, nav } = defineProps({ host: HTMLElement, list: HTMLElement, nav: HTMLElement });
const pageSize = Number(host.dataset.pageSize);
const size = Number.isSafeInteger(pageSize) && pageSize > 0 ? pageSize : 10;
const rows = Array.from(list.querySelectorAll('[data-change-item]'), node => {
  const stamp = node.querySelector('time')?.dateTime || '';
  const [year, month, day] = stamp.split('-');
  const date = stamp && (year + '年' + Number(month) + '月' + Number(day) + '日');
  const source = (node.textContent + ' ' + stamp + ' ' + date).replace(/\s+/g, '');
  return {
    node, source, stamp, month: stamp.slice(0, 7), maintenance: node.hasAttribute('data-maintenance'),
    text: normalize(source),
  };
});
const months = [...new Set(rows.map(row => row.month).filter(Boolean))].sort().reverse();
const visibleScopes = rows.some(row => row.maintenance) && rows.some(row => !row.maintenance);
const previous = listMemory(host, 'history', () => ({
  month: month.value, query: query.value, all: all.value, page: page.value,
}), forReload);
const month = ref(months.includes(previous?.month) ? previous.month : '');
const all = ref(!visibleScopes || previous?.all === true);
const query = ref(previous?.query ?? publicTerms(previous));
const search = ref(null);
const summary = ref(null);
const terms = computed(() => normalize(query.value).trim()
  .replace(/(\d{4})年\s*(\d{1,2})月(?:\s*(\d{1,2})日?)?/g, (_, y, m, d) => y + '-' + m + (d ? '-' + d : ''))
  .replace(/(\d{4})[./-](\d{1,2})(?:[./-](\d{1,2}))?/g, (_, y, m, d) =>
    y + '-' + m.padStart(2, '0') + (d ? '-' + d.padStart(2, '0') : ''))
  .split(/\s+/).filter(Boolean));
const matches = computed(() => rows.filter(row => (!month.value || row.month === month.value)
  && terms.value.every(term => row.text.includes(term))));
const reader = computed(() => matches.value.filter(row => !row.maintenance));
const result = computed(() => all.value ? matches.value : reader.value);
const count = computed(() => Math.ceil(result.value.length / size));
const page = ref(Number.isInteger(previous?.page) && previous.page >= 1 && previous.page <= count.value ? previous.page : 1);
const typed = ref(String(page.value));
const error = ref('');
const filtered = computed(() => Boolean(month.value || query.value));
const current = computed(() => result.value.slice((page.value - 1) * size, page.value * size));

// Firefox 等浏览器可能整页离开。只记已发布记录中的命中位置，不保存输入原文。
// 更新从头部插入，倒数行号在新增提交后仍指向原记录。
function forReload({ month, page, all }) {
  const filters = { month, page, all };
  if (!terms.value.length) return filters;
  const first = current.value[0];
  if (!first) return null;
  const ranges = terms.value.map(word => first.text.indexOf(word) + ':' + word.length).join(' ');
  if (ranges.length > 150) return null;
  return { ...filters, ranges, fromEnd: rows.length - rows.indexOf(first), stamp: first.stamp, chars: first.text.length };
}

function publicTerms(data) {
  if (!Number.isInteger(data?.fromEnd) || data.fromEnd < 1 || typeof data.ranges !== 'string' ||
      !/^\d+:\d+( \d+:\d+)*$/.test(data.ranges)) return '';
  const row = rows[rows.length - data.fromEnd];
  if (!row || row.stamp !== data.stamp || row.text.length !== data.chars) return '';
  return data.ranges.split(' ').map(range => {
    const [index, length] = range.split(':').map(Number);
    const original = row.source.slice(index, index + length);
    const word = row.text.slice(index, index + length);
    return normalize(original) === word ? original : word;
  }).join(' ').slice(0, 96);
}

function setPage(index) {
  page.value = index;
  typed.value = String(index);
  error.value = '';
}
watch([query, month, all], () => setPage(1));

function reset() {
  month.value = query.value = '';
  search.value.focus();
}

function revealFilters(event) {
  const filters = event.currentTarget;
  const top = (document.querySelector('.md-header')?.getBoundingClientRect().bottom || 0) + 10;
  if (filters.getBoundingClientRect().top < top) filters.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

async function move(index) {
  if (index < 1 || index > count.value) return;
  setPage(index);
  await nextTick();
  if (!host.isConnected) return;
  summary.value.focus({ preventScroll: true });
  host.scrollIntoView?.({ block: 'start' });
}
async function jump() {
  const text = typed.value.trim();
  const index = Number(text);
  if (!/^[0-9]+$/.test(text) || !Number.isSafeInteger(index) || index < 1 || index > count.value) {
    error.value = '请输入 1～' + count.value + ' 之间的整数页码。';
    await nextTick();
    if (!nav.isConnected) return;
    nav.querySelector('input').focus({ preventScroll: true });
    nav.scrollIntoView?.({ block: 'nearest' });
    return;
  }
  move(index);
}
function searchKeys(event) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Escape' && filtered.value) {
    event.stopPropagation();
    reset();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    summary.value.focus({ preventScroll: true });
  }
}

onMounted(() => {
  // 直接复用构建时的时间、标题和链接。检索和翻页仅切换可见性。
  watchEffect(() => {
    const shown = new Set(current.value);
    for (const row of rows) row.node.hidden = !shown.has(row);
    nav.hidden = count.value <= 1;
  });
});
onBeforeUnmount(() => {
  if (!host.isConnected) return;
  for (const row of rows) row.node.hidden = false;
  nav.hidden = true;
  delete host.dataset.paginationReady;
});
</script>

<template>
  <div class="updates-filter">
    <div class="updates-query" @focusin="revealFilters">
      <ElInput ref="search" v-model="query" :prefix-icon="Search" clearable maxlength="96" autocomplete="off"
               aria-label="搜索更新内容、页面或日期" placeholder="搜更新、页面或日期" @keydown="searchKeys" />
      <label v-if="months.length" class="updates-month">
        <span class="ujn-visually-hidden">按月份筛选更新</span>
        <select v-model="month">
          <option value="">全部月份</option>
          <option v-for="date in months" :key="date" :value="date">{{ date.slice(0, 4) }}年{{ Number(date.slice(5)) }}月</option>
        </select>
      </label>
    </div>
    <div v-if="visibleScopes" class="ujn-change-filter" role="group" aria-label="更新记录范围">
      <ElButton text :aria-pressed="!all" @click="all = false">内容与功能 <b>{{ reader.length }}</b></ElButton>
      <ElButton text :aria-pressed="all" @click="all = true">全部记录 <b>{{ matches.length }}</b></ElButton>
    </div>
    <div class="updates-count">
      <p ref="summary" role="status" tabindex="-1" aria-atomic="true">
        <template v-if="result.length">共 {{ result.length }} 条 · 第 {{ page }} / {{ count }} 页</template>
        <template v-else-if="matches.length">还有 {{ matches.length }} 条维护记录，可切换到“全部记录”。</template>
        <template v-else>没有匹配的更新，请换个关键词或月份。</template>
      </p>
      <ElButton v-if="filtered" type="primary" text @click="reset">清空筛选</ElButton>
    </div>
  </div>
  <Teleport :to="nav">
    <div class="updates-pages campus-ui">
      <ElButton plain :disabled="page <= 1" @click="move(page - 1)">上一页</ElButton>
      <form novalidate @submit.prevent="jump">
        <label>第
          <input id="ujn-changelog-page" v-model="typed" inputmode="numeric" autocomplete="off" pattern="[0-9]+"
                 aria-label="跳转更新页" :aria-invalid="error ? 'true' : undefined"
                 aria-describedby="ujn-changelog-page-summary ujn-changelog-page-error" @input="error = ''">
          页
        </label>
        <ElButton native-type="submit" plain>跳转</ElButton>
      </form>
      <ElButton plain :disabled="page >= count" @click="move(page + 1)">下一页</ElButton>
      <span id="ujn-changelog-page-summary">共 {{ count }} 页</span>
      <span id="ujn-changelog-page-error" role="alert" :hidden="!error">{{ error }}</span>
    </div>
  </Teleport>
</template>

<style>
#ujn-changelog[data-pagination-ready] { container-type: inline-size; }
#ujn-changelog [data-change-item][hidden] { display: none; }
.updates-filter {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: .64rem;
  margin-top: .9rem;
}
.updates-query {
  grid-column: 1 / -1;
  display: flex;
  gap: .5rem;
  scroll-margin-top: 4rem;
}
.updates-query .el-input { min-width: 0; flex: 1; }
.updates-query .el-input__wrapper { min-height: 48px; }
.updates-filter :is(input, select, button), .updates-pages :is(input, button) { scroll-margin-block: 4.5rem; }
.updates-filter [role=status]:focus-visible { outline: 2px solid var(--ujn-action); outline-offset: .18rem; border-radius: .15rem; }
.updates-month { display: flex; align-items: center; }
.updates-month select { width: 8.4rem; }
.ujn-page .updates-month select:not([multiple], [size]) {
  min-height: 48px; padding-inline: .55rem; white-space: nowrap;
}
.updates-filter .ujn-change-filter { justify-self: start; gap: .2rem; }
.updates-filter .ujn-change-filter button { min-height: 44px; font-size: .72rem; }
.updates-filter .ujn-change-filter .el-button[aria-pressed=true] {
  color: var(--ujn-action); background: var(--ujn-surface); font-weight: 650;
}
.updates-filter b { margin-left: .3rem; font-size: .68rem; font-variant-numeric: tabular-nums; }
.updates-count { display: flex; align-items: center; justify-content: space-between; gap: .25rem; min-height: 44px; }
.ujn-page .updates-count p { font-size: .68rem; line-height: 1.65; color: var(--ujn-muted); margin: 0; }
.updates-count .el-button { min-height: 44px; padding-inline: .44rem; font-size: .7rem; color: var(--ujn-action); }
.ujn-page--updates [data-campus-component] + ol.ujn-changelog__list { margin-top: .5rem; }
.md-typeset .ujn-page--updates [data-campus-component] + ol li.ujn-change {
  position: relative; border: 0; padding: .72rem 0 .72rem 1.12rem; gap: .75rem;
  grid-template-columns: 4.35rem minmax(0, 1fr);
}
.ujn-page--updates [data-campus-component] + ol li::before {
  content: ""; position: absolute; top: 0; bottom: 0; left: .25rem; width: 1px; background: var(--ujn-border);
}
.ujn-page--updates [data-campus-component] + ol li::after {
  content: ""; position: absolute; top: 1.1rem; left: .075rem; width: .39rem; height: .39rem;
  background: var(--ujn-action); border-radius: 50%; box-shadow: 0 0 0 .18rem var(--ujn-soft);
}
.ujn-page--updates [data-campus-component] + ol li[data-maintenance]::after { background: var(--ujn-muted); }
.ujn-page--updates [data-campus-component] + ol time { color: var(--ujn-muted); font-weight: 550; }
.ujn-page--updates [data-campus-component] + ol p { color: var(--ujn-ink); }
.ujn-page--updates [data-campus-component] + ol .ujn-change__scope a {
  padding: .35rem .25rem; font-size: .68rem; vertical-align: middle;
}
.ujn-page--updates [data-campus-component] + ol .ujn-change__scope a:first-child {
  font-weight: 650; padding-left: 0;
}
.updates-pages, .updates-pages form, .updates-pages label {
  display: flex; align-items: center; justify-content: center; gap: .36rem;
}
.ujn-pagination .updates-pages {
  width: 100%; flex-wrap: wrap; color: var(--ujn-muted); font-size: .71rem;
}
.ujn-pagination .updates-pages form { margin: 0; }
.ujn-pagination .updates-pages :is(.el-button, input) {
  min-height: 44px; margin: 0; border-radius: var(--ujn-field); background: var(--ujn-surface);
  border-color: var(--ujn-border); padding-inline: .57rem; color: var(--ujn-action);
}
.ujn-pagination .updates-pages .el-button:disabled { color: var(--ujn-muted); cursor: default; }
.ujn-pagination .updates-pages input { color: var(--ujn-head); width: 2.7rem; font-size: 16px; }
.ujn-pagination .updates-pages input[aria-invalid] { border-color: var(--ujn-action); }
.ujn-page--updates .ujn-pagination { scroll-margin-block: 4rem 1.5rem; }
.updates-pages [role=alert] { width: 100%; text-align: center; color: var(--ujn-action); }
@container (max-width: 32rem) {
  .updates-filter { grid-template-columns: minmax(0, 1fr); gap: .45rem; }
  .updates-query { gap: .36rem; }
  .updates-query .el-input input.el-input__inner::placeholder { font-size: .68rem; }
  .updates-month select { width: 7.2rem; }
  .updates-query .el-input__wrapper { background: var(--ujn-surface); }
  .updates-filter .ujn-change-filter { width: 100%; }
  .updates-filter .ujn-change-filter button { flex: 1; min-width: 0; padding-inline: .2rem; font-size: .7rem; }
  .updates-count { margin-top: -.25rem; }
  .md-typeset .ujn-page--updates [data-campus-component] + ol.ujn-changelog__list { margin-top: 0; }
  .md-typeset .ujn-page--updates [data-campus-component] + ol li.ujn-change {
    grid-template-columns: minmax(0, 1fr); gap: .16rem; padding-block: .63rem;
  }
  .ujn-page--updates [data-campus-component] + ol li::after { top: 1rem; }
  .ujn-pagination .updates-pages { justify-content: space-between; }
  .updates-pages, .updates-pages label, .updates-pages form { gap: .22rem; }
  .ujn-pagination .updates-pages :is(.el-button,input) { padding-inline: .38rem; }
  .updates-pages #ujn-changelog-page-summary { width: 100%; text-align: center; }
}
@container (max-width: 17rem) {
  .updates-query { flex-wrap: wrap; }
  .updates-query .el-input { flex-basis: 100%; }
  .updates-month, .updates-month select { width: 100%; }
  .updates-pages form { order: 2; width: 100%; }
  .updates-pages #ujn-changelog-page-summary { order: 3; }
  .updates-pages [role=alert] { order: 4; }
}
</style>
