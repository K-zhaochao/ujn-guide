<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { ElButton } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';

const props = defineProps({ api: Object, gpa: HTMLElement, rows: Number, help: String });
const { api } = props;
let seq = 0;
const fresh = () => ({ id: ++seq, name: '', credit: '', grade: '', creditError: false, gradeError: false });
const rows = ref(Array.from({ length: props.rows }, fresh));
const host = ref(null);
const addButton = ref(null);
const removed = ref(null);
const estimate = computed(() => {
  try {
    if (rows.value.some(row => row.creditError || row.gradeError)) throw new Error('课程学分和绩点必须为有效数字。');
    const value = api.core.weightedGpa(rows.value);
    return { value, label: '加权平均 GPA：' + (value == null ? '—' : value.toFixed(4)) };
  } catch (error) { return { value: null, label: error.message }; }
});
function update(row, field, event) {
  row[field + 'Error'] = event.target.validity.badInput;
  row[field] = event.target.value;
}
function focusName(index) {
  nextTick(() => {
    const field = host.value?.children[index]?.querySelector('input') || addButton.value?.$el;
    field?.focus();
    field?.scrollIntoView?.({ block: 'nearest' });
  });
}
function add() {
  rows.value.push(fresh());
  focusName(rows.value.length - 1);
}
function remove(index) {
  const [row] = rows.value.splice(index, 1);
  removed.value = { row, index };
  focusName(Math.min(index, rows.value.length - 1));
}
function undo() {
  const { index, row } = removed.value;
  rows.value.splice(index, 0, row);
  removed.value = null;
  focusName(index);
}
function apply() {
  if (estimate.value.value == null) return;
  props.gpa.value = estimate.value.value.toFixed(4);
  props.gpa.dispatchEvent(new Event('input', { bubbles: true }));
  props.gpa.focus({ preventScroll: true });
  props.gpa.scrollIntoView?.({ block: 'center' });
}
onMounted(() => {
  api.resetCourses = () => {
    rows.value = [fresh()];
    removed.value = null;
  };
});
onBeforeUnmount(() => { delete api.resetCourses; });
</script>

<template>
  <p class="zc-help">{{ help }}</p>
  <div class="zc-course-head" aria-hidden="true"><span>课程名称（可选）</span><span>学分</span><span>绩点</span><span></span></div>
  <div ref="host" data-zc-courses>
    <div v-for="(row, i) in rows" :key="row.id" class="zc-course-row" data-zc-course>
      <input v-model="row.name" type="text" :aria-label="'课程 ' + (i + 1) + ' 名称（可选）'" placeholder="课程名称（选填）"
             autocomplete="off" enterkeyhint="next" @keydown.enter.prevent="!$event.isComposing && $event.target.nextElementSibling.focus()">
      <input type="number" :value="row.credit" min="0" step="any" inputmode="decimal" enterkeyhint="next"
             :aria-label="'课程 ' + (i + 1) + ' 学分'" placeholder="学分" @input="update(row, 'credit', $event)"
             @keydown.enter.prevent="$event.target.nextElementSibling.focus()">
      <input type="number" :value="row.grade" min="0" max="5" step="any" inputmode="decimal" enterkeyhint="next"
             :aria-label="'课程 ' + (i + 1) + ' 绩点'" placeholder="绩点" @input="update(row, 'grade', $event)"
             @keydown.enter.prevent="i === rows.length - 1 ? add() : focusName(i + 1)">
      <ElButton text data-zc-action="remove-course" :aria-label="'移除课程 ' + (i + 1)" @click.stop="remove(i)">移除</ElButton>
    </div>
  </div>
  <div class="course-edit-actions">
    <ElButton ref="addButton" text :icon="Plus" data-zc-action="add-course" @click.stop="add">添加课程</ElButton>
    <ElButton v-if="removed" text data-zc-undo-course @click="undo">撤销移除</ElButton>
  </div>
  <p class="zc-help" data-zc-gpa-help role="status">{{ estimate.label }}</p>
  <ElButton class="zc-apply" data-zc-action="apply-gpa" :disabled="estimate.value == null" @click.stop="apply">应用到 GPA</ElButton>
</template>

<style>
.zc-calculator [data-campus-component=CourseEditor] .el-button { min-height: 44px; font-size: .7rem; }
.zc-calculator [data-campus-component=CourseEditor] .el-button.is-text { background: transparent; padding-inline: .18rem; }
.zc-calculator .zc-course-row .el-button.is-text { min-width: 44px; color: var(--zc-error); }
.course-edit-actions { display: flex; justify-content: space-between; gap: .34rem; }
.zc-calculator .course-edit-actions .el-button.is-text { margin: 0; color: var(--ujn-action); }
.zc-calculator .zc-apply { width: 100%; margin-top: .45rem; }
</style>
