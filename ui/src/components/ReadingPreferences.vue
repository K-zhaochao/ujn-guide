<script setup>
import { onMounted, ref } from 'vue';
import { ElButton, ElRadioButton, ElRadioGroup, ElSwitch } from 'element-plus';
import 'element-plus/theme-chalk/el-radio-group.css';
import 'element-plus/theme-chalk/el-radio-button.css';
import 'element-plus/theme-chalk/el-switch.css';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ preferences: Object });
const emit = defineEmits(['apply']);
const panel = ref(null);
const size = ref('normal');
const loose = ref(false);
const font = ref('system');

function open() {
  const [stored] = props.preferences.read();
  size.value = stored?.size || 'normal';
  loose.value = Boolean(stored?.loose);
  font.value = stored?.font === 'kai' ? 'kai' : 'system';
  panel.value.showModal();
}
function reset() {
  size.value = 'normal';
  loose.value = false;
  font.value = 'system';
}
function save() {
  props.preferences.write(size.value === 'normal' && !loose.value && font.value === 'system'
    ? [] : [{ size: size.value, loose: loose.value, font: font.value }]);
  emit('apply');
  panel.value.close();
}
onMounted(open);
defineExpose({ open });
</script>

<template>
  <dialog ref="panel" class="ujn-dialog reading-preferences" aria-labelledby="reader-title"
          @keydown.stop @click.self="panel.close()">
    <header>
      <h2 id="reader-title">阅读设置</h2>
      <button type="button" class="ujn-icon-button" aria-label="关闭阅读设置" @click="panel.close()">
        <SiteIcon name="close" />
      </button>
    </header>
    <div class="read-options">
      <p class="read-sample" :data-size="size" :class="{ loose, 'read-kai': font === 'kai' }">
        泉城的四季，从济大校园里的一场春雨开始。
      </p>
      <div class="read-choice">
        <span>正文字号</span>
        <ElRadioGroup v-model="size" aria-label="正文字号">
          <ElRadioButton value="normal">标准</ElRadioButton>
          <ElRadioButton value="large">大</ElRadioButton>
          <ElRadioButton value="larger">特大</ElRadioButton>
        </ElRadioGroup>
      </div>
      <div class="read-choice">
        <span>正文字体</span>
        <ElRadioGroup v-model="font" aria-label="正文字体">
          <ElRadioButton value="system">系统</ElRadioButton>
          <ElRadioButton value="kai">霞鹜文楷</ElRadioButton>
        </ElRadioGroup>
      </div>
      <div class="read-choice">
        <span>加宽行距</span>
        <ElSwitch v-model="loose" aria-label="加宽行距" />
      </div>
      <small>用于本站的指南和长文，只在此浏览器生效。</small>
      <div class="read-choice read-confirm">
        <ElButton text @click="reset">恢复默认</ElButton>
        <ElButton type="primary" @click="save">应用设置</ElButton>
      </div>
    </div>
  </dialog>
</template>

<style>
.ujn-page .reading-preferences { width: min(21rem, 100% - 1.4rem); }
.reading-preferences .read-options { padding: .85rem 1rem 1rem; }
.reading-preferences h2 { margin: 0; padding: 0; }
.reading-preferences small { color: var(--ujn-muted); font-size: .67rem; opacity: 1; }
.reading-preferences .read-sample {
  display: flex;
  align-items: center;
  margin: 0 0 .85rem;
  padding: .7rem;
  border-radius: var(--ujn-edge);
  min-height: 5.8rem;
  background: var(--ujn-soft);
  color: var(--ujn-head);
  font-size: .82rem;
  line-height: 1.85;
}
.read-sample[data-size=large] { font-size: .95rem; }
.read-sample[data-size=larger] { font-size: 1.07rem; }
.reading-preferences .read-sample.read-kai { font-family: "UJN WenKai", var(--ujn-ui-font); }
.read-sample.loose { line-height: 2.16; }
.reading-preferences .read-choice { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .4rem; margin-block: .65rem; }
.reading-preferences .read-confirm { margin-block: .8rem 0; }
.reading-preferences .read-confirm button { min-height: 44px; }
.read-choice .el-radio-button__inner { min-width: 44px; padding: .7rem .56rem; }
.read-choice .el-radio-button {
  --el-radio-button-checked-bg-color: var(--ujn-selected);
  --el-radio-button-checked-text-color: var(--ujn-on-selected);
  --el-radio-button-checked-border-color: var(--ujn-selected);
}
.read-choice .el-switch { --el-switch-on-color: var(--ujn-brand); --el-switch-off-color: var(--ujn-muted); }
.read-choice .el-radio-button:has(:focus-visible) .el-radio-button__inner { outline: 2px solid var(--ujn-action); outline-offset: 3px; }
</style>
