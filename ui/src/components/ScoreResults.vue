<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import SiteIcon from './SiteIcon.vue';
import { requiredQuality } from '../score-target.js';

const props = defineProps({ source: Object });
const { root, aside, api, state, jump } = props.source;
const result = computed(() => state.value.result);
const remaining = computed(() => state.value.pending.length);
const first = computed(() => state.value.pending[0]);
const invalid = computed(() => Boolean(first.value?.invalid));
const displayed = value => value == null ? '—' : value.toFixed(4);
const target = ref('');
const tip = computed(() => requiredQuality(api.core, state.value.gpa, target.value));
const confirming = ref(false);
const cancel = ref(null);
const reset = ref(null);
const summary = jump.parentElement;
let observer;

watchEffect(() => { aside.dataset.invalid = String(invalid.value); });
watch(state, () => { confirming.value = false; });
onMounted(() => {
  if (!window.IntersectionObserver) return;
  // 到达结果和原作者说明后，试算栏已随表单离开，恢复底部导航。
  observer = new IntersectionObserver(([entry]) => {
    const rect = entry.boundingClientRect;
    summary.toggleAttribute('data-past', rect.height > 0 && rect.top < 60 && entry.intersectionRatio < .85);
  }, { rootMargin: '-60px 0px 0px', threshold: [0, .85, 1] });
  observer.observe(summary);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  summary.removeAttribute('data-past');
  delete api.publish;
  jump.remove();
});
function focusNext() {
  const control = first.value?.control;
  if (!control?.isConnected) return;
  control.focus({ preventScroll: true });
  control.scrollIntoView?.({ block: 'center' });
}
async function confirm() {
  confirming.value = true;
  await nextTick();
  cancel.value?.$el.focus({ preventScroll: true });
  cancel.value?.$el.scrollIntoView?.({ block: 'nearest' });
}
function keep() {
  confirming.value = false;
  nextTick(() => reset.value?.$el.focus());
}
function clear() {
  target.value = '';
  confirming.value = false;
  api.reset();
  nextTick(() => root.querySelector('#zc-gpa')?.focus());
}
</script>

<template>
  <Teleport :to="jump">
    <ElButton v-if="result && remaining" text @click="focusNext">补填 {{ remaining }} 项</ElButton>
  </Teleport>
  <div class="zc-result-line">
    <p id="zc-result-title" class="zc-result-eyebrow">综合测评试算结果</p>
    <span>已填 {{ state.total - remaining }} / {{ state.total }}</span>
  </div>
  <div class="zc-total" role="status" aria-live="polite" aria-atomic="true">
    <span class="zc-sr-only">综合测评成绩：</span><output data-zc-total>{{ displayed(result?.total) }}</output>
  </div>
  <p class="zc-result-state" data-zc-result-state>{{ state.message }}</p>
  <div v-if="result" class="zc-meter" aria-hidden="true">
    <span :style="{ width: (result.academicPart * 20) + '%' }"></span>
    <span :style="{ width: (result.qualityPart * 20) + '%' }"></span>
  </div>
  <div class="zc-contributions">
    <span>学业贡献<small>75%</small><strong data-zc-academic-part>{{ displayed(result?.academicPart) }}</strong></span>
    <span>素质贡献<small>25%</small><strong data-zc-quality-part>{{ displayed(result?.qualityPart) }}</strong></span>
  </div>
  <ElButton v-if="first" class="zc-fill" text data-zc-next @click="focusNext">
    {{ invalid ? '修正' : '补填' }}{{ first.label }}
    <SiteIcon name="chevron" />
  </ElButton>
  <dl class="zc-breakdown">
    <div><dt>平均学分绩点</dt><dd data-zc-gpa-total>{{ displayed(result?.gpa) }}</dd></div>
    <div><dt>综合素质评价</dt><dd><span data-zc-quality-total>{{ displayed(result?.quality) }}</span> <small>/ 100</small></dd></div>
    <div data-zc-detail-result :hidden="state.mode !== 'detail'"><dt>思想品德行为习惯</dt><dd><span data-zc-review-total>{{ displayed(result?.review) }}</span> <small>/ 30</small></dd></div>
    <div data-zc-detail-result :hidden="state.mode !== 'detail'"><dt>综合能力表现</dt><dd><span data-zc-ability-total>{{ displayed(result?.ability) }}</span> <small>/ 70</small></dd></div>
  </dl>
  <details class="zc-disclosure zc-target">
    <summary>目标综测需要多少素质分？</summary>
    <div class="zc-disclosure-content">
      <label for="zc-goal">目标综测分</label>
      <ElInput id="zc-goal" v-model="target" inputmode="decimal" placeholder="0–5，例如 3.8"
               autocomplete="off" maxlength="9" aria-describedby="zc-goal-hint" clearable />
      <p id="zc-goal-hint" class="zc-help" role="status">{{ tip || '按 0.01 分步长反推，以当前 GPA 和四位小数的综测结果为准。' }}</p>
    </div>
  </details>
  <p class="zc-formula">GPA × 75%<br>＋ 综合素质评价 ÷ 20 × 25%</p>
  <p class="zc-help">结果保留 4 位小数，以学院、教务处公布的成绩为准。</p>
  <div v-if="confirming" class="zc-reset-prompt" @keydown.esc.stop="keep">
    <p>将清空本页已填的成绩和课程。</p>
    <ElButton ref="cancel" @click="keep">取消</ElButton>
    <ElButton type="danger" plain data-zc-action="reset" @click.stop="clear">确认清空</ElButton>
  </div>
  <ElButton v-else ref="reset" text class="zc-reset" @click="confirm">清空重填</ElButton>
</template>

<style>
.zc-result-line { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .15rem; }
.zc-result-line span { color: var(--ujn-muted); font-size: .64rem; font-variant-numeric: tabular-nums; }
.zc-calculator .zc-result[data-campus-component] { background: var(--ujn-surface); min-width: 0; }
.zc-calculator .zc-result[data-campus-component] .zc-result-state { min-height: auto; font-size: .68rem; margin-bottom: .65rem; }
.zc-calculator .zc-result[data-campus-component] .zc-breakdown { font-size: .68rem; }
.zc-calculator .zc-result .zc-meter {
  display: flex; gap: 2px; background: var(--ujn-border); height: .46rem; border-radius: 4px; overflow: hidden;
}
.zc-meter span:first-child, .zc-contributions span:first-child small::before { background: var(--ujn-action); }
.zc-meter span + span, .zc-contributions span + span small::before { background: var(--ujn-teal); }
.zc-calculator .zc-meter + .zc-contributions { border-top: 0; }
.zc-calculator .zc-contributions small {
  display: inline-flex; align-items: center; margin-left: .22rem; gap: .16rem;
  color: var(--ujn-muted); opacity: 1; font-size: .62rem;
}
.zc-contributions small::before { content: ""; width: .34rem; height: .34rem; border-radius: 2px; }
.zc-calculator .zc-result .el-button { font-size: .68rem; min-height: 44px; }
.zc-calculator .zc-fill.el-button.is-text { width: 100%; background: var(--ujn-soft); color: var(--ujn-action); padding: .36rem; }
.zc-calculator .zc-fill .ujn-icon { margin-left: .2rem; width: .78rem; }
.zc-calculator .zc-result .zc-reset.el-button.is-text { width: 100%; margin: .4rem 0 0; color: var(--ujn-muted); background: transparent; }
.zc-calculator .zc-reset-prompt { font-size: .72rem; }
.zc-calculator .zc-reset-prompt .el-button { padding: .42rem .48rem; }
.zc-calculator .zc-target summary { font-weight: 620; }
.zc-calculator .zc-target input.el-input__inner:not([type="radio"]):not([type="file"]) {
  padding: 0; border: none; box-shadow: none; background: transparent;
}
.zc-next:empty { display: none; }
.zc-calculator .zc-summary[data-past]:not(:focus-within) { visibility: hidden; pointer-events: none; }
.zc-calculator .zc-next { margin-left: auto; }
.zc-calculator .zc-next .el-button.is-text {
  padding: .15rem; min-height: 44px; background: transparent; margin: 0; color: var(--ujn-action); font-size: .68rem;
}
.zc-calculator .zc-next .el-button.is-text span { color: inherit; font-size: inherit; }
@media (max-width: 380px) {
  .zc-calculator .zc-summary { padding: .4rem; gap: .25rem; }
  .zc-calculator .zc-summary > div:first-child { min-width: 0; }
  .zc-calculator .zc-summary > div:first-child span { font-size: .61rem; }
  .zc-calculator .zc-summary .zc-button { flex: none; padding: .4rem .5rem; }
}
@media (min-width: 761px) and (max-height: 760px) {
  .zc-calculator .zc-result[data-campus-component] { position: static; }
}
</style>
