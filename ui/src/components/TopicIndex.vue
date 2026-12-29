<script setup>
import { computed, onBeforeUnmount, ref, watchEffect } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { ArrowDown, Search } from '@element-plus/icons-vue';
import { theme } from '../appearance.js';
import { listen } from '../runtime.js';
import { listMemory } from '../list-memory.js';
import { matchService } from '../services.js';

const props = defineProps({ page: HTMLElement, source: Object, filterPlaces: Function });
const { groups, noun, intro } = props.source;
const field = ref(null);
const prior = listMemory(props.page, 'topics', () => ({ query: query.value, area: area.value }));
const query = ref(typeof prior?.query === 'string' ? prior.query.slice(0, 80) : '');
const area = ref(groups.some(g => g.id === prior?.area) ? prior.area : '');
const active = computed(() => Boolean(query.value.trim() || area.value));
const results = computed(() => groups.map(group => {
  const items = area.value && area.value !== group.id ? [] : group.items;
  const hits = props.filterPlaces ? props.filterPlaces(items, query.value) :
    items.filter(item => matchService(item.text, query.value));
  return { group, hits: new Set(hits) };
}));
const count = computed(() => results.value.reduce((sum, record) => sum + record.hits.size, 0));
function reset(focus = false) {
  query.value = '';
  area.value = '';
  if (focus) field.value?.focus();
}
function reveal() {
  const id = location.hash.slice(1);
  if (id && (groups.some(group => group.id === id) || intro.some(node => node.id === id))) reset();
}
function keydown(event) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Escape') reset();
  if (event.key === 'Enter') field.value.blur();
}
listen(window, 'hashchange', reveal);
listen(window, 'ujn-fragment', reveal);
watchEffect(() => {
  for (const node of intro) node.toggleAttribute('data-service-hidden', active.value);
  for (const { group, hits } of results.value) {
    // 数量由主题样式绘制，原始标题仍可直接用作目录、书签和站内搜索文本。
    const heading = group.blocks[0];
    if (theme.value === 'endfield') heading.dataset.fieldCount = hits.size + ' 项';
    else heading.removeAttribute('data-field-count');
    for (const block of group.blocks) block.toggleAttribute('data-service-hidden', !hits.size);
    for (const item of group.items) item.element.toggleAttribute('data-service-hidden', !hits.has(item));
  }
});
onBeforeUnmount(() => {
  for (const group of groups) group.blocks[0].removeAttribute('data-field-count');
  for (const node of props.page.querySelectorAll('[data-service-hidden]')) node.removeAttribute('data-service-hidden');
});
</script>

<template>
  <div class="topic-bar">
    <ElInput ref="field" v-model="query" :prefix-icon="Search" size="large" maxlength="80" enterkeyhint="search"
             :placeholder="source.placeholder" :aria-label="'搜索本页' + noun" autocomplete="off" @keydown="keydown" />
    <label v-if="groups.length > 1" class="topic-filter" :class="{ selected: area }">
      <select v-model="area" :aria-label="'按分类筛选' + noun">
        <option value="">全部分类</option>
        <option v-for="group in groups" :key="group.id" :value="group.id">{{ group.title }}</option>
      </select>
      <ArrowDown aria-hidden="true" />
    </label>
  </div>
  <div v-if="active" class="topic-feedback">
    <span role="status">{{ count ? '找到 ' + count + ' 项' : '没有匹配的' + noun }}</span>
    <ElButton text type="primary" @click="reset()">清除筛选</ElButton>
    <ElButton v-if="!count && query.trim()" type="primary" data-ujn-open-search :data-query="query.trim()"
              aria-haspopup="dialog" aria-controls="ujn-search">全站搜索</ElButton>
  </div>
</template>

<style>
.topic-bar, .topic-feedback { display: flex; gap: .45rem; align-items: center; font-family: var(--ujn-ui-font); }
.topic-bar { margin: .8rem 0 .2rem; }
.topic-bar .el-input { min-width: 0; flex: 1; }
.topic-bar .el-input input::placeholder { font-size: .71rem; }
.topic-filter { position: relative; flex: none; max-width: 40%; }
.ujn-page .topic-filter select {
  appearance: none;
  width: 100%;
  min-width: 0;
  border-radius: var(--ujn-edge);
  padding: 0 1.56rem 0 .6rem;
  border: 1px solid var(--ujn-border);
  background: var(--ujn-surface);
  color: var(--ujn-ink);
  font: 550 .72rem/1.4 var(--ujn-ui-font);
  height: 48px;
  text-overflow: ellipsis;
  cursor: pointer;
}
.ujn-page .topic-filter.selected select { color: var(--ujn-action); border-color: var(--ujn-action); }
.topic-filter > svg { position: absolute; top: 50%; transform: translateY(-50%); right: .52rem; width: .75rem; color: var(--ujn-muted); pointer-events: none; }
.topic-feedback { flex-wrap: wrap; color: var(--ujn-muted); font-size: .68rem; line-height: 1.5; margin-bottom: .28rem; }
.topic-feedback span { margin-right: auto; }
.topic-feedback .el-button { min-height: 44px; padding-inline: .42rem; }
.topic-feedback .el-button.is-text { background: transparent; }
.ujn-page [data-campus-component=TopicIndex] + h2 { margin-top: .85rem; }
@media (max-width: 600px) {
  .topic-bar .el-input__wrapper { background: var(--ujn-surface); }
  .ujn-page .topic-filter select { font-size: max(.72rem, 16px); }
}
@media (max-width: 370px) {
  .topic-bar .el-input__prefix { display: none; }
  .topic-bar .el-input__wrapper { padding-inline: .45rem; }
  .ujn-page .topic-filter select { padding-inline-start: .37rem; }
}
</style>
