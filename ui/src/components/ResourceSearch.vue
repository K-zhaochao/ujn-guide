<script setup>
import { ref } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search, Close } from '@element-plus/icons-vue';

const props = defineProps({ meta: Object, query: String, filter: String });
const emit = defineEmits(['change', 'pick', 'submit', 'clear']);
const field = ref(null);
function focus() { field.value?.focus(); }
function clear() {
  emit('clear');
  focus();
}
function keydown(event) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    emit('submit');
  }
  if (event.key === 'Escape' && props.query) {
    event.preventDefault();
    event.stopPropagation();
    clear();
  }
}
defineExpose({ focus });
</script>

<template>
  <div class="resource-search">
    <ElInput ref="field" :model-value="query" :prefix-icon="Search" size="large" :aria-label="meta.label"
             :aria-describedby="meta.description"
             autocomplete="off" enterkeyhint="search" :maxlength="meta.max" :placeholder="meta.placeholder"
             :data-shelf-query="meta.type === 'shelf' ? '' : null" :spellcheck="false"
             @update:model-value="emit('change', $event)" @keydown="keydown">
      <template #suffix>
        <ElButton v-if="query" v-bind="{ ['data-' + meta.type + '-clear']: '' }" text :icon="Close"
                  aria-label="清空检索词" @click="clear" />
      </template>
    </ElInput>
    <div class="resource-types" role="group" :aria-label="meta.category">
      <ElButton v-for="label in meta.chips" :key="label" text :aria-pressed="label === filter"
                @click="emit('pick', label === filter ? '' : label)">{{ label }}</ElButton>
    </div>
  </div>
</template>

<style>
.ujn-page .resource-search .el-input__wrapper { min-height: 48px; padding-right: .14rem; }
.ujn-page .resource-search .el-input input.el-input__inner { min-height: 44px; }
.ujn-page .resource-search .el-input input::placeholder { font-size: .74rem; }
.ujn-page .resource-search .el-input button.is-text {
  margin: 0; padding-inline: .4rem; min-width: 44px; min-height: 44px;
  background: transparent; color: var(--ujn-muted); font-size: .97rem;
}
.ujn-page .resource-types {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: .28rem;
  margin-top: .48rem;
}
.ujn-page .resource-types .el-button.is-text {
  padding: .2rem .55rem;
  height: 44px;
  border-radius: var(--ujn-field);
  font: 540 .7rem/1.5 var(--ujn-ui-font);
  color: var(--ujn-ink);
  background: var(--ujn-page-bg);
}
.ujn-page .resource-types .el-button.is-text[aria-pressed=true] {
  background: var(--ujn-soft);
  color: var(--ujn-action);
  box-shadow: inset 0 0 0 1px var(--ujn-ring);
}
@media (max-width: 600px) {
  .ujn-page .resource-search .el-input__wrapper { background: var(--ujn-surface); }
  .ujn-page .resource-types { gap: .25rem; }
  .ujn-page .resource-types .el-button.is-text {
    flex: 1 1 auto;
    font-size: .67rem;
    padding-inline: .23rem;
    background: var(--ujn-surface);
    border: 1px solid var(--ujn-border);
  }
  .shelves .resource-types .el-button.is-text { background: var(--ujn-soft); border-color: transparent; }
}
@media (max-width: 374px) {
  .ujn-page .resource-types { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); }
  [data-transfer-controls] .resource-search .resource-types { grid-template-columns: repeat(4,minmax(0,1fr)); }
}
</style>
