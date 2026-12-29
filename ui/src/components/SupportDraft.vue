<script setup>
import { computed, nextTick, reactive, ref, watch, watchEffect } from 'vue';
import { ElButton, ElInput } from 'element-plus';

const props = defineProps({ source: Object });
const { mode, api } = props.source;
const drafts = reactive(api.drafts);
const spec = computed(() => api.modes[mode.value]);
const draft = computed(() => drafts[mode.value]);
const preview = computed(() => draft.value ? api.compose(mode.value, draft.value) : '');
const place = ref(null);
const description = ref(null);
const message = ref('');
const invalid = ref('');
const copying = ref(false);
const cleared = ref(null);
let revision = 0;

watchEffect(() => {
  if (draft.value) api.markCampus(draft.value.campus);
});
// 两项说明只保留在页面内，切换问题或继续编辑后不再接受之前的剪贴板回调。
watch([mode, draft], () => {
  revision++;
  invalid.value = message.value = '';
  copying.value = false;
  cleared.value = null;
}, { flush: 'sync', deep: true });
props.source.focus = async () => {
  await nextTick();
  if (!draft.value) return;
  const field = draft.value.place.trim() ? description : place;
  field.value?.focus({ preventScroll: true });
  api.composer.scrollIntoView?.({ block: 'start' });
};
function reset() {
  const previous = { ...draft.value };
  drafts[mode.value] = api.defaults(previous.campus);
  cleared.value = previous;
  message.value = '本项说明已清空。';
  nextTick(() => place.value?.focus());
}
function undo() {
  if (!cleared.value) return;
  drafts[mode.value] = cleared.value;
  message.value = '已恢复本项说明。';
  nextTick(() => description.value?.focus());
}
async function copy() {
  const missing = !draft.value.place.trim() ? 'place' : !draft.value.description.trim() ? 'description' : '';
  if (missing) {
    invalid.value = missing;
    message.value = missing === 'place' ? '请先填写具体位置。' : '请补充故障现象。';
    (missing === 'place' ? place : description).value?.focus();
    return;
  }
  const id = ++revision;
  copying.value = true;
  try {
    await navigator.clipboard.writeText(preview.value);
    if (id !== revision || !api.root.isConnected) return;
    message.value = mode.value === 'repair' ? '说明已复制，尚未提交。请到学校报修页粘贴并提交。' :
      '说明已复制。请联系所在校区的网络运维人员。';
  } catch {
    if (id !== revision || !api.root.isConnected) return;
    const box = api.composer.querySelector('[data-draft-preview]');
    box.focus();
    box.select();
    message.value = '无法自动复制。请手动复制上方选中的说明。';
  } finally {
    if (id === revision) copying.value = false;
  }
}
</script>

<template>
  <template v-if="draft">
    <div class="support-draft-title">
      <h2 id="draft-title">整理{{ spec.title }}</h2>
      <ElButton v-if="cleared" text type="primary" data-draft-undo @click="undo">撤销清空</ElButton>
      <ElButton v-else text data-draft-clear @click="reset">清空本项</ElButton>
    </div>
    <p class="support-note">{{ api.hint }}</p>
    <fieldset>
      <legend>所在校区</legend>
      <div class="support-options">
        <label v-for="(name, key) in api.campuses" :key="key">
          <input v-model="draft.campus" type="radio" name="support-campus" autocomplete="off" :value="key">
          <span>{{ name }}</span>
        </label>
      </div>
    </fieldset>
    <label class="support-field" for="draft-place">具体位置</label>
    <ElInput id="draft-place" ref="place" v-model="draft.place" :placeholder="spec.location" :maxlength="api.placeLimit"
             :aria-invalid="invalid === 'place'" aria-describedby="draft-status" enterkeyhint="next" data-draft-place
             autocomplete="off" @keydown.enter="!$event.isComposing && description?.focus()" />
    <fieldset>
      <legend>故障类型</legend>
      <div class="support-options" data-draft-categories>
        <label v-for="([name], i) in spec.categories" :key="name">
          <input v-model="draft.category" type="radio" name="support-category" autocomplete="off" :value="i">
          <span>{{ name }}</span>
        </label>
      </div>
    </fieldset>
    <label class="support-field" for="draft-description">出现时间和现象</label>
    <ElInput id="draft-description" ref="description" v-model="draft.description" type="textarea" :rows="3" resize="vertical"
             :aria-invalid="invalid === 'description'" aria-describedby="draft-status" data-draft-description
             :maxlength="api.detailLimit" :placeholder="spec.categories[draft.category][1]" autocomplete="off" />
    <div class="support-preview">
      <label for="draft-preview">说明预览</label>
      <span>{{ draft.description.length }} / {{ api.detailLimit }} 字</span>
      <textarea id="draft-preview" data-draft-preview :value="preview" rows="3" readonly autocomplete="off"
                placeholder="填写位置和现象后，可在这里核对要复制的文字。"></textarea>
    </div>
    <ElButton class="support-button primary" data-draft-copy :disabled="copying" @click="copy">
      {{ copying ? '复制中…' : '复制说明' }}
    </ElButton>
    <p id="draft-status" class="support-note" data-draft-status role="status" aria-atomic="true">{{ message }}</p>
  </template>
</template>

<style>
.ujn-support .support-draft-title .el-button { background: transparent; font-size: .7rem; font-weight: 560; }
.ujn-support .support-compose .el-input__wrapper { min-height: 46px; margin-top: .3rem; }
.ujn-support .support-compose .el-input input.el-input__inner {
  min-height: 44px; padding: 0; margin: 0; background: transparent; border: 0;
}
.ujn-support .support-compose .el-input__wrapper:has([aria-invalid="true"]) {
  box-shadow: inset 0 0 0 2px var(--el-color-danger);
}
.ujn-support .support-compose .el-textarea textarea { margin-top: .3rem; box-shadow: none; }
.ujn-support .support-compose .el-textarea textarea:focus {
  border-color: var(--ujn-action); outline: 2px solid var(--ujn-ring);
}
.ujn-support .support-compose .support-preview span { float: right; color: var(--ujn-muted); font-size: .68rem; }
</style>
