<script setup>
import { nextTick, onBeforeUnmount, ref, shallowRef, watchEffect } from 'vue';
import { ElButton, ElSwitch } from 'element-plus';
import 'element-plus/theme-chalk/el-switch.css';
import { ArrowDown } from '@element-plus/icons-vue';
import { listen, siteURL } from '../runtime.js';
import { listMemory } from '../list-memory.js';

const props = defineProps({ source: Object });
const { source } = props;
const state = shallowRef(source.state);
const onlyPending = ref(false);
const page = source.panel.closest('.ujn-page');
const shortcuts = new Map();
if (page) {
  const prior = listMemory(page, 'arrival', () => ({ pending: onlyPending.value }));
  onlyPending.value = Boolean(prior?.pending && state.value.pending.length);
  for (const link of page.querySelectorAll('a[data-finder-link]')) {
    const path = link.dataset.finderLink;
    if (!/^(site-guide|phone-book)\/#[-a-z]+$/.test(path)) continue;
    shortcuts.set(link, link.href);
    link.href = siteURL(path);
  }
}
const boxes = [...source.tasks.values()];
function jump() {
  const box = state.value.pending[0];
  if (!box?.isConnected) return;
  box.focus({ preventScroll: true });
  box.closest('li').scrollIntoView?.({ block: 'center' });
}
listen(source.panel, 'arrivalupdate', () => {
  state.value = source.state;
  const focused = document.activeElement;
  if (!state.value.pending.length) onlyPending.value = false;
  if (onlyPending.value && boxes.includes(focused) && focused.checked) {
    // 隐藏当前任务后，不让键盘焦点无故回到页头。
    const following = state.value.pending.find(box => focused.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING);
    nextTick(() => (following || state.value.pending[0])?.focus());
  }
});
watchEffect(() => {
  const { pending } = state.value;
  for (const box of boxes) box.closest('li').hidden = onlyPending.value && !pending.includes(box);
});
onBeforeUnmount(() => {
  for (const [link, original] of shortcuts) link.href = original;
  for (const box of boxes) box.closest('li').hidden = false;
});
</script>

<template>
  <div class="arrival-count">
    <strong role="status" data-arrival-count>{{ state.title }}</strong>
    <ElButton data-reset-progress text :disabled="!state.checked" @click="source.reset">重置进度</ElButton>
  </div>
  <progress aria-label="开学清单完成进度" :value="state.checked" :max="state.total" />
  <small>{{ source.hint }}</small>
  <div v-if="state.pending.length" class="arrival-actions">
    <label><ElSwitch v-model="onlyPending" aria-label="只看待办" />只看待办</label>
    <ElButton type="primary" text data-next-arrival @click="jump">
      <span>下一项</span>
      <span>{{ state.pending[0].getAttribute('aria-label') }}</span>
      <ArrowDown aria-hidden="true" />
    </ElButton>
  </div>
</template>

<style>
.ujn-arrival[data-campus-component] { border-radius: var(--ujn-edge); padding-block: .35rem .5rem; }
.ujn-arrival .el-button { min-height: 44px; background: transparent; padding-inline: .2rem; font-weight: 550; }
.ujn-arrival .arrival-actions { margin-top: .37rem; gap: .15rem; flex-wrap: wrap; }
.arrival-actions label {
  display: inline-flex;
  gap: .38rem;
  align-items: center;
  min-height: 44px;
  color: var(--ujn-ink);
  font-size: .7rem;
  cursor: pointer;
}
.arrival-actions .el-switch { --el-switch-off-color: var(--ujn-muted); }
.arrival-actions .el-button > span { gap: .25rem; }
.arrival-actions .el-button span span:first-child { font-weight: 430; color: var(--ujn-muted); }
.arrival-actions svg { width: .72rem; }
.ujn-page .ujn-arrival-list li { scroll-margin-block: 4.5rem; }
.ujn-page .ujn-arrival-list li[hidden] { display: none; }
.ujn-page .ujn-arrival-list li:has(input:focus-visible) { outline: 2px solid var(--ujn-action); }
@media (max-width: 380px) {
  .arrival-actions .el-button span span:first-child { display: none; }
}
</style>
