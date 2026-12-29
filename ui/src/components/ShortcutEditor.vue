<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import { normalize } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';
import ShortcutIcon from './ShortcutIcon.vue';

const props = defineProps({ api: Object, services: Object });
const emit = defineEmits(['changed']);
const dialog = ref(null);
const content = ref(null);
const preview = ref(null);
const query = ref('');
const draft = ref(props.api.selection());
const slot = ref(0);
let initial;
const options = computed(() => {
  const keys = normalize(query.value).split(/\s+/);
  return [...props.api.entries.keys()].filter(id => !draft.value.includes(id) &&
    keys.every(key => normalize(props.services[id].label).includes(key)));
});

function open() {
  initial = props.api.selection();
  draft.value = [...initial];
  slot.value = 0;
  query.value = '';
  dialog.value.showModal();
  content.value.scrollTop = 0;
}
async function focusSlot() {
  await nextTick();
  preview.value.children[slot.value].focus({ preventScroll: true });
  content.value.scrollTop = 0;
}
function move(step) {
  const source = slot.value;
  const to = source + step;
  if (!draft.value[to]) return;
  [draft.value[source], draft.value[to]] = [draft.value[to], draft.value[source]];
  slot.value = to;
  focusSlot();
}
function choose(id) {
  draft.value[slot.value] = id;
  query.value = '';
  focusSlot();
}
function reset() {
  slot.value = 0;
  draft.value = [...props.api.defaults];
  query.value = '';
  focusSlot();
}
function apply() {
  const changed = initial.join() !== draft.value.join();
  if (changed && initial.join() !== props.api.selection().join() &&
      !window.confirm('其他标签页已更改首页入口，是否使用当前设置？')) return;
  dialog.value.close();
  if (!changed) return;
  const ids = draft.value.join() === props.api.defaults.join() ? [] : [...draft.value];
  props.api.choices.write(ids, '首页入口已更新');
  emit('changed');
}
defineExpose({ open });
onMounted(open);
</script>

<template>
  <dialog ref="dialog" class="ujn-dialog quick-editor campus-ui" aria-labelledby="quick-title"
          aria-describedby="quick-guide" data-pagefind-ignore @keydown.stop @click.self="dialog.close()">
    <header>
      <h2 id="quick-title">设置首页入口</h2>
      <button type="button" class="ujn-icon-button" data-close aria-label="关闭设置" @click="dialog.close()">
        <SiteIcon name="close" />
      </button>
    </header>
    <div ref="content" class="quick-content">
      <p id="quick-guide">点选一格，再移动或替换。仅本机生效。</p>
      <div ref="preview" class="quick-grid quick-preview" role="group" aria-label="首页当前顺序">
        <button v-for="(id, index) in [...draft, 'all']" :key="index" type="button" :data-quick="id"
                :aria-pressed="id !== 'all' ? slot === index : undefined" :disabled="id === 'all'"
                :aria-label="services[id].label" @click="slot = index">
          <ShortcutIcon :id="id" :item="services[id]" />
        </button>
      </div>
      <div class="quick-order">
        <strong role="status" aria-atomic="true">第 {{ slot + 1 }} 格 · {{ services[draft[slot]].name }}</strong>
        <ElButton data-before :disabled="slot === 0" aria-label="前移一格" @click="move(-1)">← 前移</ElButton>
        <ElButton data-after :disabled="slot === draft.length - 1" aria-label="后移一格" @click="move(1)">后移 →</ElButton>
      </div>
      <div class="quick-replace">
        <h3>替换成</h3>
        <ElInput v-model="query" :prefix-icon="Search" aria-label="筛选可替换的服务" placeholder="查找其他入口"
                 maxlength="50" clearable />
      </div>
      <div class="quick-grid quick-library" role="group" aria-label="可替换的服务">
        <button v-for="id in options" :key="id" type="button" :data-quick="id"
                :aria-label="services[id].label" @click="choose(id)">
          <ShortcutIcon :id="id" :item="services[id]" />
        </button>
      </div>
      <p v-if="!options.length" role="status">找不到其他入口，请查看上方已选项或换个关键词。</p>
    </div>
    <div class="quick-actions">
      <ElButton text data-defaults @click="reset">恢复默认</ElButton>
      <ElButton text data-close @click="dialog.close()">取消</ElButton>
      <ElButton type="primary" data-apply @click="apply">保存</ElButton>
    </div>
  </dialog>
</template>

<style>
.quick-replace { display: flex; align-items: center; justify-content: space-between; gap: .45rem; margin-block: .5rem; }
.quick-replace .el-input { max-width: min(11.5rem, 74%); }
.ujn-page .quick-replace h3 { margin: 0; }
.ujn-page .quick-editor .el-button + .el-button { margin-inline-start: 0; }
.ujn-page .quick-editor .el-button { font-family: var(--ujn-ui-font); }
.quick-editor .el-button.is-disabled { background: var(--ujn-page-bg); color: var(--ujn-muted); }
.quick-editor .el-input__wrapper { background: var(--ujn-page-bg); border-radius: var(--ujn-field); }
.quick-editor .el-input input.el-input__inner { font-size: max(16px,.74rem); padding: 0; background: none; outline: none; }
.quick-editor .el-input__wrapper:focus-within { box-shadow: 0 0 0 2px var(--ujn-action); }
.quick-editor .el-input__inner::placeholder { color: var(--ujn-muted); }
</style>
