<script setup>
import { computed, ref, shallowRef, watch } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search, ArrowDown, ArrowUp } from '@element-plus/icons-vue';
import { listen } from '../runtime.js';

const props = defineProps({ source: Object });
const { source } = props;
const field = ref(null);
const query = ref(source.input.value);
const result = shallowRef(source.result);
const groups = source.groups.filter(group => group.open !== null);
const expanded = ref(false);
function update() {
  expanded.value = groups.every(({ block }) => block.hidden || block.open);
}
for (const { heading, block } of groups) {
  listen(block, 'toggle', update);
  if (!source.phone || !heading) continue;
  listen(heading, 'click', event => {
    // 点击名称也能展开，保留原生 summary 的键盘操作、链接及独立的收藏按钮。
    if (event.target.closest('button, a') || window.getSelection()?.toString()) return;
    block.querySelector('summary')?.click();
  });
}
watch(query, text => {
  result.value = source.apply(text);
  update();
}, { flush: 'sync' });
update();

function toggle() {
  const expand = !expanded.value;
  for (const { block } of groups) if (!block.hidden) block.open = expand;
  update();
}
function clear() {
  query.value = '';
  field.value.focus();
}
function submit(event) {
  event.preventDefault();
  field.value?.blur();
}
const canExpand = computed(() => groups.length > 0 && result.value.count > 0);
</script>

<template>
  <div class="directory-filter">
    <ElInput id="ujn-directory-query" ref="field" v-model="query" type="search" enterkeyhint="search"
             :placeholder="source.input.placeholder" :aria-label="source.label" :prefix-icon="Search"
             aria-describedby="ujn-directory-status" autocomplete="off" maxlength="100"
             @keydown.esc="clear" @keydown.enter="!$event.isComposing && submit($event)" />
    <ElButton v-if="query" text type="primary" @click="clear">清除</ElButton>
  </div>
  <div class="directory-summary">
    <span id="ujn-directory-status" role="status">{{ result.message }}</span>
    <ElButton v-if="canExpand" text type="primary" :icon="expanded ? ArrowUp : ArrowDown" @click="toggle">
      {{ expanded ? '全部收起' : '全部展开' }}
    </ElButton>
  </div>
</template>

<style>
.ujn-page .ujn-directory-search[data-campus-component] {
  margin: .75rem 0 .55rem;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: none;
}
.directory-filter, .directory-summary {
  display: flex;
  align-items: center;
  gap: .45rem;
}
.ujn-page .directory-filter .el-input__wrapper { min-height: 48px; background: var(--ujn-surface); }
.ujn-directory-search .el-input input.el-input__inner { flex: 1; min-height: 42px; }
.ujn-page .ujn-directory-search .el-button {
  padding-inline: .25rem;
  flex: none;
  min-height: 44px;
  min-width: 44px;
  border: 0;
  background: none;
  font-size: .68rem;
}
.directory-summary {
  justify-content: space-between;
  color: var(--ujn-muted);
  font-size: .67rem;
  min-height: 42px;
}
.directory-summary .el-button .el-icon + span { margin-left: .2rem; }
</style>
