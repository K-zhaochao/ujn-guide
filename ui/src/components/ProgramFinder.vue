<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watchEffect } from 'vue';
import { ElButton, ElSwitch } from 'element-plus';
import 'element-plus/theme-chalk/el-switch.css';
import DirectoryGroups from './DirectoryGroups.vue';
import ProgramRows from './ProgramRows.vue';
import ResourceSearch from './ResourceSearch.vue';
import { listMemory } from '../list-memory.js';

const props = defineProps({ api: Object, meta: Object });
const { api } = props;
const field = ref(null);
const panel = ref(null);
const results = ref(null);
const query = ref(api.state.query);
const filter = ref(api.state.filter);
const showingAll = ref(Boolean(api.state.all));
const selected = shallowRef(api.state.selected);
const onlyDifferent = ref(false);
const schools = [...api.browse.querySelectorAll('a[href]')].map(link => {
  const name = link.querySelector('strong')?.textContent;
  const icon = link.querySelector('.twemoji svg[viewBox="0 0 24 24"] path')?.getAttribute('d');
  const items = api.programs.filter(item => item.school === name).map(item => ({ item }));
  return { name, icon, url: link.href, items };
});
// 目录不完整时保留原始的学院入口，不让单个缺失条目影响其余方案。
const inline = schools.length > 0 && schools.every(school => school.items.length);
const expanded = ref('');
// 仅记住公开方案的相对路径，返回时从本次目录取值，避免使用过期的学分或附件。
const prior = listMemory(api.root, 'programs', () => ({
  query: query.value, filter: filter.value, all: showingAll.value, differences: onlyDifferent.value, school: expanded.value,
  first: selected.value[0]?.url || '', second: selected.value[1]?.url || '',
}));
if (prior) {
  if (schools.some(school => school.url === prior.school)) expanded.value = prior.school;
  query.value = (prior.query || '').slice(0, props.meta.max);
  filter.value = props.meta.chips.includes(prior.filter) ? prior.filter : '';
  showingAll.value = prior.all === true;
  selected.value = [...new Set([prior.first, prior.second])]
    .map(url => api.programs.find(item => item.url === url && !item.collection)).filter(Boolean);
  onlyDifferent.value = selected.value.length === 2 && prior.differences === true;
}
const pair = computed(() => selected.value.length === 2);
const searching = computed(() => Boolean(query.value.trim() || filter.value || showingAll.value));
const matches = computed(() => searching.value ? api.findPrograms(api.programs, query.value, filter.value) : []);
const status = computed(() => {
  if (!searching.value) return api.schoolCount + ' 个学院 · ' + (api.programs.length - api.collections) +
    ' 个专业与方向 · ' + api.collections + ' 份合集';
  return matches.value.length ? '找到 ' + matches.value.length + ' 份方案' : '没有匹配的方案';
});
const fields = computed(() => api.fields.filter(([key]) => !onlyDifferent.value ||
  (selected.value[0]?.[key] || '') !== (selected.value[1]?.[key] || '')));

watchEffect(() => {
  api.browse.hidden = inline || searching.value;
  api.remember({ query: query.value, filter: filter.value, all: showingAll.value, selected: selected.value });
});
onMounted(() => api.bind(value => {
  filter.value = '';
  showingAll.value = false;
  query.value = value;
}));
onBeforeUnmount(() => { api.browse.hidden = false; });

function showAll() {
  showingAll.value = !searching.value;
  expanded.value = '';
  query.value = filter.value = '';
}
async function toggle(item, button) {
  const before = button?.getBoundingClientRect().top;
  const first = selected.value.length === 0;
  if (selected.value.includes(item)) selected.value = selected.value.filter(other => other !== item);
  else if (selected.value.length < 2) selected.value = [...selected.value, item];
  onlyDifferent.value = false;
  await nextTick();
  if (!selected.value.length) return field.value?.focus();
  if (first && button?.isConnected) {
    // 从长列表选择第一项后不移动列表，方便接着选择相邻方向。
    button.focus({ preventScroll: true });
    if (panel.value?.getBoundingClientRect().top < 0) {
      const delta = button.getBoundingClientRect().top - before;
      if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
      api.notice('已选择' + item.name + '，再选一个专业进行对比。');
    }
    return;
  }
  panel.value?.querySelector('h2')?.focus({ preventScroll: true });
  panel.value?.scrollIntoView?.({ block: pair.value ? 'start' : 'nearest' });
}
function focusFirst() { results.value?.querySelector('a')?.focus(); }
</script>

<template>
  <div data-program-controls>
    <ResourceSearch ref="field" :meta="meta" :query="query" :filter="filter"
                    @change="query = $event" @pick="filter = $event" @submit="focusFirst" @clear="query = ''" />
  </div>
  <section v-if="selected.length" ref="panel" data-program-compare aria-labelledby="program-comparison">
    <div class="compare-toolbar">
      <h2 id="program-comparison" tabindex="-1">{{ pair ? '专业对比' : '再选一个专业进行对比' }}</h2>
      <label v-if="pair"><ElSwitch v-model="onlyDifferent" aria-label="只看差异" />只看差异</label>
    </div>
    <div v-if="!pair" class="ujn-program-first">
      <a :href="api.link(selected[0])">{{ selected[0].name }}</a>
      <ElButton text :aria-label="'移除' + selected[0].name" @click="toggle(selected[0])">移除</ElButton>
    </div>
    <template v-else>
      <table class="ujn-program-table" aria-label="两份培养方案摘要对比">
        <thead>
          <tr>
            <th scope="col">专业</th>
            <th v-for="item in selected" :key="item.url" scope="col">
              <a :href="api.link(item)">{{ item.name }}</a>
              <ElButton text :aria-label="'移除' + item.name" @click="toggle(item)">移除</ElButton>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="[key, label] in fields" :key="key">
            <th scope="row">{{ label }}</th>
            <td v-for="item in selected" :key="item.url">{{ item[key] || '见原件' }}</td>
          </tr>
          <tr v-if="!fields.length"><td colspan="3">已收录的摘要字段相同，请核对各自原件。</td></tr>
        </tbody>
      </table>
      <p>仅对比已收录的附件。不同版本可能有变化，请核对适用年级。</p>
    </template>
  </section>
  <div class="ujn-program-meta">
    <span role="status">{{ status }}</span>
    <ElButton text data-program-reset @click="showAll">{{ searching ? '全部学院' : '全部专业' }}</ElButton>
  </div>
  <DirectoryGroups v-if="inline && !searching" v-model="expanded" :groups="schools" label="按学院浏览培养方案" programs>
    <template #default="{ unit }">
      <ProgramRows :matches="unit.items" :selected="selected" :api="api" grouped @toggle="toggle" />
      <a class="unit-original" :href="unit.url">查看{{ unit.name }}完整方案 ›</a>
    </template>
  </DirectoryGroups>
  <div v-if="searching" ref="results" data-program-results>
    <ProgramRows :matches="matches" :selected="selected" :api="api" @toggle="toggle" />
    <p v-if="!matches.length">可以换用专业全称、专业代码或核心课程名，也可以返回全部学院浏览原件。</p>
  </div>
</template>

<style>
.compare-toolbar { display: flex; align-items: center; gap: .45rem; justify-content: space-between; margin-bottom: .42rem; }
.compare-toolbar label {
  display: inline-flex;
  align-items: center;
  gap: .32rem;
  font-size: .7rem;
  min-height: 44px;
  cursor: pointer;
  color: var(--ujn-ink);
}
.compare-toolbar .el-switch { --el-switch-off-color: var(--ujn-muted); }
.ujn-page [data-program-compare] .compare-toolbar h2 { margin: 0; }
.ujn-page [data-program-compare] .el-button, .ujn-page .ujn-program-meta .el-button, .ujn-page .ujn-program-result .el-button {
  min-height: 44px;
  padding-inline: .38rem;
  color: var(--ujn-action);
  font-size: .7rem;
  background: transparent;
}
.ujn-page .ujn-program-result .el-button[aria-pressed=true] { color: var(--ujn-action); background: var(--ujn-soft); }
.ujn-page .ujn-program-result .el-button > span { margin: 0; color: inherit; }
.ujn-page .ujn-program-first .el-button { flex: none; }
.ujn-page [data-program-compare] .ujn-program-table th .el-button { display: flex; margin-inline: auto; }
@media (max-width: 600px) {
  .ujn-page [data-program-compare] { background: var(--ujn-surface); border: 1px solid var(--ujn-border); border-radius: var(--ujn-edge); }
  .ujn-page [data-program-results] { background: var(--ujn-surface); border: 1px solid var(--ujn-border); border-radius: var(--ujn-edge); padding-inline: .62rem; }
  .ujn-page .ujn-program-result:last-child { border-bottom: 0; }
}
</style>
