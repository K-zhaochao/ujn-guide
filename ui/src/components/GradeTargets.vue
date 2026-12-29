<script setup>
import { computed, nextTick, reactive, ref, watch, watchEffect } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Minus, Plus } from '@element-plus/icons-vue';
import { listen } from '../runtime.js';

const props = defineProps({ root: HTMLElement, api: Object });
const { root, api } = props;
const fromAddress = () => location.hash === '#gpa' ? 'gpa' : 'exam';
const mode = ref(fromAddress());
const drafts = reactive({ exam: {}, gpa: {} });
const plan = computed(() => api.plans[mode.value]);
const draft = computed(() => drafts[mode.value]);
const empty = computed(() => plan.value.fields.every(([key]) => !draft.value[key]));
const result = computed(() => api.calculate(mode.value, draft.value));
const description = computed(() => api.summary(mode.value, result.value, empty.value));
const estimate = ref(0);
const forecast = computed(() => result.value.project?.(estimate.value));
const display = computed(() => api.formatScore(mode.value, estimate.value));
const buttons = [...root.querySelectorAll('.ujn-switch [data-mode]')];
const unit = computed(() => mode.value === 'exam' ? '1 分' : '0.01');
watch(result, value => { estimate.value = value.required ?? plan.value.max; }, { immediate: true });
watchEffect(() => {
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode.value));
});
function activate(name) {
  mode.value = name;
  history.replaceState(history.state, '', location.pathname + location.search + (name === 'gpa' ? '#gpa' : ''));
}
for (const button of buttons) listen(button, 'click', () => activate(button.dataset.mode));
listen(root, 'ujn-targetlocation', () => { mode.value = fromAddress(); });
// 只接收用户确认的两个汇总数。表格、课程名、核对记录仍由原成绩单弹窗管理。
listen(root, 'ujn-grade-result', async event => {
  const { current, earned } = event.detail;
  event.preventDefault();
  Object.assign(drafts.gpa, { current, earned });
  activate('gpa');
  await nextTick();
  root.querySelector('#target-current')?.scrollIntoView?.({ block: 'center' });
});

async function example() {
  for (const [key, , , value] of plan.value.fields) draft.value[key] = value;
  await nextTick();
  api.focusResult(root);
}
async function clear() {
  drafts[mode.value] = {};
  await nextTick();
  root.querySelector('[data-fields] input')?.focus();
}
function step(direction) {
  const { units, max } = plan.value;
  const ticks = Math.round(estimate.value * units) + direction;
  estimate.value = Math.max(0, Math.min(ticks / units, max));
}
async function advance(event, i) {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  await nextTick();
  const inputs = [...root.querySelectorAll('[data-fields] input')];
  if (inputs[i + 1]) inputs[i + 1].focus();
  else if (result.value.project) api.focusResult(root);
  else inputs.find(input => !input.value || input.getAttribute('aria-invalid') === 'true')?.focus();
}
</script>

<template>
  <div class="target-inputs">
    <div class="target-heading">
      <strong data-input-title>{{ plan.title }}</strong>
      <ElButton v-if="empty" text type="primary" data-example @click="example">填入示例</ElButton>
      <ElButton v-else text type="primary" data-clear @click="clear">清空</ElButton>
    </div>
    <div :key="mode" data-fields>
      <div v-for="([key, label, suffix, demo], i) in plan.fields" :key="key" class="target-field">
        <label :for="'target-' + key">{{ label }}</label>
        <ElInput :id="'target-' + key" v-model="draft[key]" inputmode="decimal" maxlength="12" autocomplete="off"
                 :placeholder="'如 ' + demo" :aria-invalid="String(Boolean(result.errors?.[key]))"
                 :aria-describedby="'target-' + key + '-error'" :enterkeyhint="i === plan.fields.length - 1 ? 'done' : 'next'"
                 @keydown.enter="advance($event, i)">
          <template v-if="suffix" #suffix>{{ suffix }}</template>
        </ElInput>
        <span :id="'target-' + key + '-error'" class="target-error">{{ result.errors?.[key] }}</span>
      </div>
    </div>
    <p class="target-hint" data-help>{{ plan.help }}</p>
  </div>
  <div class="target-output">
    <div role="status" aria-atomic="true">
      <strong data-result-label>{{ description.title }}</strong>
      <div class="target-result" :class="{ unreachable: result.possible === false }" data-result>{{ description.score }}</div>
      <p data-explain>{{ description.info }}</p>
    </div>
    <div v-if="forecast" data-simulation>
      <label for="target-estimate"><span data-range-label>{{ plan.estimate }}</span><b data-range-value>{{ display }}</b></label>
      <div class="target-adjust">
        <ElButton :icon="Minus" :disabled="estimate <= 0" :aria-label="'减少 ' + unit" @click="step(-1)" />
        <div>
          <input id="target-estimate" v-model.number="estimate" type="range" min="0" :max="plan.max" :step="1 / plan.units"
                 :aria-valuetext="display">
          <div class="target-scale" aria-hidden="true"><span>0</span><span data-scale-max>{{ plan.max }}</span></div>
        </div>
        <ElButton :icon="Plus" :disabled="estimate >= plan.max" :aria-label="'增加 ' + unit" @click="step(1)" />
      </div>
      <div class="target-preview" aria-live="polite">
        <span data-projection-title>{{ plan.total }}</span>
        <strong data-projection :class="{ 'meets-target': forecast.meets }">{{ forecast.label }}{{ plan.suffix }} · {{ forecast.meets ? '达标' : '未达标' }}</strong>
      </div>
    </div>
  </div>
</template>

<style>
.target-layout[data-campus-component] { gap: .65rem; }
.target-layout[data-campus-component] .target-inputs, .target-layout[data-campus-component] .target-output {
  border-radius: var(--ujn-edge);
  box-shadow: none;
}
.target-layout .target-field .el-input__wrapper { border-radius: var(--ujn-field); }
.target-layout .target-field .el-input__wrapper:has([aria-invalid=true]) { border-color: var(--target-warn); }
.target-layout .target-field input.el-input__inner { font-size: max(.83rem, 16px); min-height: 44px; }
.target-layout .target-field input.el-input__inner::placeholder { font-size: .73rem; }
.target-layout .target-field .el-input__suffix { color: var(--ujn-muted); font-size: .7rem; }
.target-layout .target-field .el-input__suffix-inner { white-space: nowrap; }
.target-layout .target-heading .el-button.is-text { padding-inline: .25rem; min-height: 44px; }
.target-layout[data-campus-component] .target-output { background: var(--ujn-soft); }
.target-layout[data-campus-component] [data-result-label] { max-width: 100%; }
.target-adjust { display: grid; grid-template-columns: 44px minmax(0,1fr) 44px; gap: .65rem; padding-block: .35rem; }
.target-adjust .el-button { width: 44px; min-height: 44px; padding: 0; background: var(--ujn-surface); }
.target-adjust .el-button[disabled] { opacity: .55; }
.target-adjust .el-icon { font-size: .86rem; }
.target-layout[data-campus-component] .target-preview { margin-top: .5rem; }
.target-layout[data-campus-component] .target-preview strong { font-size: .84rem; }
@media (max-width: 600px) {
  .target-layout[data-campus-component] .target-field { margin-block: .35rem; }
  .target-layout[data-campus-component] .target-output { padding: .75rem; }
  .target-layout[data-campus-component] [role=status] {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    column-gap: .28rem;
  }
  .target-layout[data-campus-component] .target-result { font-size: 1.49rem; margin: 0; }
  .target-layout[data-campus-component] .target-result.unreachable { font-size: 1rem; }
  .target-layout[data-campus-component] p[data-explain] { width: 100%; margin-top: .26rem; }
  .target-layout[data-campus-component] [data-simulation] { margin-top: .6rem; padding-top: .6rem; }
}
</style>
