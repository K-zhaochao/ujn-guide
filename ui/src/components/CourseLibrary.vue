<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { ElButton } from 'element-plus';
import ResourceSearch from './ResourceSearch.vue';

const props = defineProps({ api: Object });
const { api } = props;
const initial = api.current();
const query = ref(initial.query);
const group = ref(initial.group);
const type = ref(initial.type);
const order = ref('');
const shown = ref(initial.shown || api.batchSize);
const field = ref(null);
const list = ref(null);
const resources = [
  { key: 'papers', name: '试卷', unit: '套试卷' },
  { key: 'questions', name: '题目', unit: '道题' },
  { key: 'files', name: '文件', unit: '个文件' },
];
const types = { '全部资料': '', '有试卷': 'papers', '有题目': 'questions', '有文件': 'files' };
const meta = {
  type: 'course', label: '课程名或简称', max: 100, category: '资料类型', description: 'library-status',
  placeholder: '搜课程名或简称，如操作系统、OS', chips: Object.keys(types),
};
const active = computed(() => meta.chips.find(label => types[label] === type.value));
const term = computed(() => api.normalize(query.value));
const matches = computed(() => {
  const hits = api.find(term.value, group.value, type.value);
  const key = order.value;
  return key ? hits.sort((a, b) => b[key] - a[key]) : hits;
});
const visible = computed(() => matches.value.slice(0, shown.value));
const remaining = computed(() => matches.value.length - visible.value.length);
const message = computed(() => {
  if (!matches.value.length) return '没有匹配的课程，试试其他名称或重置筛选。';
  const total = (group.value ? group.value + ' · ' : '') +
    (term.value || type.value || group.value ? '找到 ' : '共收录 ') + matches.value.length + ' 门课程';
  return remaining.value ? total + '，已显示 ' + visible.value.length + ' 门' : total;
});
watch([term, group, type, order], () => { shown.value = api.batchSize; });
function reset() {
  query.value = group.value = type.value = order.value = '';
  shown.value = api.batchSize;
  field.value?.focus();
}
function focus(index) {
  const target = list.value?.children[index] || list.value?.nextElementSibling;
  target?.focus();
  target?.scrollIntoView?.({ block: 'nearest' });
}
async function more() {
  const index = visible.value.length;
  shown.value += api.batchSize;
  await nextTick();
  focus(index);
}
</script>

<template>
  <div class="ujn-library__title">
    <strong id="library-title">课程目录</strong>
    <small>搜索词只在本页使用</small>
  </div>
  <div class="course-controls" role="search" aria-labelledby="library-title">
    <ResourceSearch ref="field" :meta="meta" :query="query" :filter="active" @change="query = $event"
                    @clear="query = ''" @pick="type = types[$event] || ''" @submit="focus(0)" />
    <div class="course-selectors">
      <select v-model="group" name="category" aria-label="课程分类" aria-controls="library-results">
        <option value="">全部分类</option>
        <option v-for="[name, count] in api.groups" :key="name" :value="name">{{ name }}（{{ count }}）</option>
      </select>
      <select v-model="order" name="order" aria-label="课程排序" aria-controls="library-results">
        <option value="">默认排序</option>
        <option v-for="item in resources" :key="item.key" :value="item.key">{{ item.name }}最多</option>
      </select>
      <ElButton text type="primary" aria-label="重置搜索和筛选" @click="reset">重置</ElButton>
    </div>
  </div>
  <div id="library-status" class="ujn-library__status" role="status">{{ message }}</div>
  <small v-if="api.source" class="ujn-library__source">{{ api.source }}</small>
  <div id="library-results" ref="list" class="ujn-library__results" aria-busy="false">
    <a v-for="course in visible" :key="course.id" class="ujn-library__course" target="_blank"
       rel="noopener noreferrer" :href="api.origin + '/#/?course=' + encodeURIComponent(course.id)">
      <strong>{{ course.name }}</strong>
      <small>{{ course.category }}</small>
      <small class="ujn-library__counts">
        <span v-for="{ key, unit } in resources" :key="key" :class="{ 'has-material': !!course[key] }">
          <b>{{ course[key] }}</b> {{ unit }}
        </span>
      </small>
      <span>打开 ↗</span>
    </a>
  </div>
  <ElButton v-if="!matches.length" class="course-empty" @click="reset">查看全部课程</ElButton>
  <ElButton v-if="remaining" class="ujn-library__more" aria-controls="library-results" @click="more">
    加载更多课程（{{ Math.min(api.batchSize, remaining) }} 门）
  </ElButton>
</template>

<style>
.ujn-library .ujn-library__panel[data-campus-component] {
  background: transparent;
  border: 0;
  padding: 0;
  font-family: var(--ujn-ui-font);
}
.course-controls { display: grid; gap: .46rem; margin-top: .55rem; }
.course-selectors {
  display: grid;
  gap: .32rem;
  grid-template-columns: minmax(0, 1fr) minmax(0, .88fr) auto;
}
.course-selectors select {
  height: 44px;
  min-width: 0;
  width: 100%;
  text-overflow: ellipsis;
  font: 16px/1.4 var(--ujn-ui-font);
  padding-inline: .46rem;
  color: var(--ujn-ink);
  background-color: var(--ujn-surface);
  border: 1px solid var(--ujn-border);
  border-radius: var(--ujn-field);
}
.ujn-library .course-selectors .el-button {
  min-height: 44px; padding-inline: .4rem; background: transparent; color: var(--ujn-action);
}
.ujn-library [data-campus-component] .ujn-library__course { gap: .16rem .4rem; }
.ujn-library [data-campus-component] .ujn-library__counts {
  display: flex; flex-wrap: wrap; gap: .16rem .82rem;
  padding-top: .24rem; margin: 0; border: 0;
}
.ujn-library .el-button:is(.ujn-library__more,.course-empty) { width: 100%; min-height: 46px; margin-top: .68rem; }
@media (min-width: 1100px) {
  .course-controls { grid-template-columns: 1.1fr 1fr; align-items: start; }
  .course-selectors select, .ujn-library .course-selectors .el-button { height: 48px; }
}
@media (max-width: 374px) {
  .ujn-page .course-controls .resource-types { grid-template-columns: repeat(4, minmax(0,1fr)); }
  .ujn-page .course-selectors select:not([multiple], [size]) { padding-inline: .32rem; gap: .14rem; white-space: nowrap; }
  .course-selectors { grid-template-columns: minmax(0,1fr) minmax(0,1fr) auto; }
}
</style>
