<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import { ElButton } from 'element-plus';
import { listen } from '../runtime.js';
import ResourceSearch from './ResourceSearch.vue';

const props = defineProps({ meta: Object, api: Object });
const { api, meta } = props;
const shelves = meta.type === 'shelf';
const input = ref(null);
const text = ref('');
const result = ref(null);
const expanded = ref(false);
const active = computed(() => shelves ? meta.chips.find(name => api.clean(text.value) === api.clean(name)) || '' : text.value.trim());
function sync() {
  expanded.value = api.groups.every(({ node }) => node.hidden || node.open);
}
function change(value, linked = false) {
  text.value = value;
  if (shelves) api.show(value, linked);
  else {
    result.value = api.update(value);
    sync();
  }
}
function reset() {
  change('');
  input.value.focus();
}
function focus() {
  if (!shelves) return api.focus();
  const first = api.root.querySelector('[data-shelf]:not([hidden]) h2') || api.root.querySelector('[data-shelf-reset]');
  if (first.tagName === 'H2') first.tabIndex = -1;
  first.focus({ preventScroll: true });
  first.scrollIntoView?.({ block: 'center' });
}
function toggle() {
  for (const { node } of api.groups) if (!node.hidden) node.open = !expanded.value;
  sync();
}
if (shelves) {
  function fromLocation() {
    const room = api.rooms.find(item => location.hash === '#shelf-' + item.number);
    change(room?.number || '', true);
    if (room) nextTick(() => {
      if (room.node.isConnected && !room.node.hidden) room.node.scrollIntoView?.({ block: 'center' });
    });
  }
  listen(api.root, 'shelflocation', fromLocation);
  listen(api.root.querySelector('[data-shelf-reset]'), 'click', reset);
  onMounted(fromLocation);
} else {
  for (const { node } of api.groups) listen(node, 'toggle', sync);
  onMounted(() => { if (!api.bind(change)) change(api.previous); });
}
</script>

<template>
  <ResourceSearch ref="input" :meta="meta" :query="text" :filter="active"
                  @change="change" @pick="change" @clear="reset" @submit="focus" />
  <div v-if="!shelves && result" class="reference-meta">
    <p role="status">{{ result.message }}</p>
    <ElButton v-if="result.schools" text type="primary" @click="toggle">{{ expanded ? '全部收起' : '全部展开' }}</ElButton>
  </div>
</template>

<style>
.reference-meta { display: flex; align-items: center; justify-content: space-between; gap: .32rem; }
.ujn-page .reference-meta .el-button { padding-inline: .2rem; min-height: 44px; font-size: .68rem; background: transparent; }
</style>
