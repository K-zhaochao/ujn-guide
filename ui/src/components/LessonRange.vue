<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { ElButton } from 'element-plus';

const { source } = defineProps({ source: Object });
const { api, range } = source;
const expanded = ref(false);
const start = ref(-1);
const button = ref(null);
const panel = ref(null);
const from = computed(() => api.periods.findIndex(row => row[0] === range.value?.start));
const to = computed(() => api.periods.findIndex(row => row[1] === range.value?.end));
const hint = computed(() => {
  if (start.value >= 0) return '从第 ' + (start.value + 1) + ' 节开始，再点结束节次';
  if (from.value >= 0 && to.value >= from.value) return range.value.start + '–' + range.value.end + '，可重新点选';
  return '先点开始节次，再点结束节次';
});
watch(range, value => {
  if (!value) expanded.value = false;
  start.value = -1;
}, { flush: 'sync' });
function marked(index) {
  return start.value >= 0 ? index === start.value : from.value >= 0 && index >= from.value && index <= to.value;
}
async function toggle() {
  start.value = -1;
  expanded.value = !expanded.value;
  await nextTick();
  if (expanded.value) panel.value?.scrollIntoView?.({ block: 'nearest' });
}
async function select(index) {
  if (start.value < 0 || index < start.value) {
    start.value = index;
    return;
  }
  api.chooseRange(start.value, index);
  expanded.value = false;
  await nextTick();
  button.value?.$el.focus({ preventScroll: true });
  button.value?.$el.closest('.plan-lesson')?.scrollIntoView?.({ block: 'nearest' });
}
</script>

<template>
  <ElButton ref="button" class="range-toggle" plain data-select-range type="primary"
            :aria-expanded="expanded" aria-controls="plan-range" @click="toggle">
    <template v-if="expanded">收起</template><template v-else><span class="range-verb">选</span>连堂</template>
  </ElButton>
  <div id="plan-range" class="range-options" ref="panel" :hidden="!expanded">
    <p role="status">{{ hint }}</p>
    <div role="group" aria-label="连续上课节次">
      <ElButton v-for="([begin, finish], index) in api.periods" :key="index" text :data-slot-number="index + 1"
                :aria-label="'第 ' + (index + 1) + ' 节，' + begin + ' 至 ' + finish"
                :aria-pressed="marked(index)" @click="select(index)">
        <strong>第 {{ index + 1 }} 节</strong><small>{{ begin }}</small>
      </ElButton>
    </div>
  </div>
</template>

<style scoped>
.range-toggle.el-button { min-height: 44px; padding: 0 .55rem; border-radius: var(--ujn-field); margin-inline-start: .38rem; color: var(--ujn-action); }
.range-options { grid-column: 1 / -1; margin-top: .4rem; }
.range-options p { margin: .3rem 0; font-size: .7rem; color: var(--ujn-muted); }
.range-options > div { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .3rem; }
.range-options .el-button { color: var(--ujn-ink); background: var(--ujn-page-bg); height: 2.9rem; padding: .2rem 0; border-radius: var(--ujn-field); }
.range-options .el-button :deep(> span) { display: grid; gap: .23rem; }
.range-options small { font-size: .63rem; font-weight: 500; color: var(--ujn-muted); opacity: 1; }
.range-options strong { color: inherit; font-size: .7rem; }
.range-options .el-button.is-text[aria-pressed=true] { background: var(--ujn-selected); color: var(--ujn-on-selected); }
.range-options .el-button.is-text[aria-pressed=true]:hover { color: var(--ujn-on-selected); }
.range-options .el-button[aria-pressed=true] small { color: inherit; }
@media(max-width: 350px) { .range-verb { display: none; } }
</style>
