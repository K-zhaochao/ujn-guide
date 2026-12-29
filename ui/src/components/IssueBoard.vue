<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search, TopRight } from '@element-plus/icons-vue';
import { normalize } from '../runtime.js';
import IssueThread from './IssueThread.vue';

const { api, initial } = defineProps({ api: Object, initial: Object });
const title = ref(initial.title);
const message = ref(initial.body);
const formError = ref('');
function compose() {
  formError.value = '';
  try {
    const url = api.draft(title.value, message.value);
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch (error) {
    formError.value = error.message;
  }
}

const tabs = [{ key: 'open', name: '讨论中' }, { key: 'closed', name: '已处理' }];
const filters = ref(null);
const tab = ref(initial.state);
const page = ref(1);
const pending = ref(true);
const items = shallowRef([]);
const more = ref(false);
const failure = ref('');
const query = ref('');
let revision = 0;
const matches = computed(() => {
  const words = normalize(query.value).split(/\s+/);
  return items.value.filter(row => words.every(word => row.match.includes(word)));
});
const notice = computed(() => {
  if (pending.value) return '正在加载留言…';
  if (failure.value) return failure.value;
  if (!items.value.length) {
    if (more.value || page.value > 1) return '本页没有公开留言，可以翻页继续查看。';
    return tab.value === 'open' ? '当前没有留言，欢迎提第一个建议。' : '暂时没有已处理的留言。';
  }
  if (query.value.trim()) return matches.value.length ? '本页找到 ' + matches.value.length + ' 条留言' : '本页没有匹配的留言';
  return '';
});
async function load(state, number) {
  const mine = ++revision;
  tab.value = state;
  page.value = number;
  pending.value = true;
  failure.value = '';
  items.value = [];
  more.value = false;
  try {
    const result = await api.list(state, number);
    if (mine !== revision) return;
    items.value = result.items.map(issue => {
      const labels = Array.isArray(issue.labels)
        ? issue.labels.map(label => typeof label === 'string' ? label : label?.name).filter(Boolean) : [];
      const match = normalize(['#' + issue.number, issue.user?.login, issue.title, issue.body_text || issue.body, ...labels].join(' '));
      return { issue, match, labels };
    });
    more.value = result.next;
  } catch (error) {
    if (mine === revision) failure.value = error.message;
  } finally {
    if (mine === revision) pending.value = false;
  }
}
function changeTab(state) {
  if (state === tab.value) return;
  query.value = '';
  load(state, 1);
}
function switchKey(event) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : Number(tab.value === 'open');
  filters.value.querySelectorAll('[role=tab]')[index].focus({ preventScroll: true });
  changeTab(tabs[index].key);
}
async function turn(number) {
  if (pending.value || number < 1) return;
  load(tab.value, number);
  await nextTick();
  filters.value.querySelector('[aria-selected=true]').focus({ preventScroll: true });
  filters.value.scrollIntoView({ block: 'start', behavior: 'instant' });
}
onMounted(() => load(tab.value, 1));
onUnmounted(() => { revision++; });
</script>

<template>
  <form class="issue-form" :action="api.base + '/new'" method="get" autocomplete="off" target="_blank" rel="noopener noreferrer"
        @submit.prevent="compose" @input="formError = ''">
    <label for="gh-message-title">标题</label>
    <ElInput id="gh-message-title" v-model="title" name="title" required maxlength="100" :placeholder="initial.titleHint" clearable />
    <label for="gh-message-body">留言 <small>{{ message.length }} / 1200</small></label>
    <ElInput id="gh-message-body" v-model="message" type="textarea" name="body" required maxlength="1200"
             :autosize="{ minRows: 3, maxRows: 9 }" :placeholder="initial.bodyHint" />
    <p v-if="formError" role="alert" class="issue-error">{{ formError }}</p>
    <div class="issue-actions">
      <ElButton type="primary" native-type="submit">去 GitHub 发布留言 <TopRight aria-hidden="true" /></ElButton>
      <a :href="initial.mirror" target="_blank" rel="noopener noreferrer">{{ initial.mirrorText }}</a>
    </div>
    <p>{{ initial.hint }}</p>
  </form>
  <div class="issue-filters" ref="filters">
    <div class="issue-tabs" role="tablist" aria-label="留言状态" @keydown="switchKey">
      <ElButton v-for="option in tabs" :id="'issue-tab-' + option.key" :key="option.key" text
                role="tab" aria-controls="issue-results" :data-state="option.key"
                :aria-selected="tab === option.key" :tabindex="tab === option.key ? 0 : -1"
                @click="changeTab(option.key)">{{ option.name }}</ElButton>
    </div>
    <a :href="api.base" target="_blank" rel="noopener noreferrer">查看全部留言 <TopRight aria-hidden="true" /></a>
  </div>
  <section id="issue-results" role="tabpanel" :aria-labelledby="'issue-tab-' + tab" tabindex="0">
    <ElInput v-if="items.length || query" v-model="query" clearable :prefix-icon="Search" type="search"
             maxlength="100" aria-label="筛选本页留言" placeholder="在本页查找标题、作者或标签" />
    <div class="issue-status" role="status" aria-live="polite">
      {{ notice }}
      <ElButton v-if="failure" @click="load(tab, page)">重试</ElButton>
      <ElButton v-else-if="query && !pending && !matches.length" text @click="query = ''">清空筛选</ElButton>
    </div>
    <ol class="gh-issues__list" :aria-busy="pending">
      <IssueThread v-for="row in items" v-show="matches.includes(row)" :key="row.issue.number" :api="api" :row="row" />
    </ol>
    <nav v-if="page > 1 || more" class="issue-pager" aria-label="留言分页">
      <ElButton :disabled="pending || page < 2" @click="turn(page - 1)">上一页</ElButton>
      <span>第 {{ page }} 页</span>
      <ElButton :disabled="pending || !more" @click="turn(page + 1)">下一页</ElButton>
    </nav>
  </section>
</template>

<style scoped>
.issue-form { display: grid; min-width: 0; margin: .8rem 0 1.2rem; padding: .8rem; border: 1px solid var(--ujn-border); border-radius: var(--ujn-edge); background: var(--ujn-surface); }
.issue-form label { display: flex; justify-content: space-between; margin-bottom: .25rem; font: 600 .76rem/1.5 var(--ujn-ui-font); }
.issue-form label:not(:first-child), .issue-actions { margin-top: .65rem; }
.issue-form small, .issue-form p { opacity: 1; font: 400 .67rem/1.6 var(--ujn-ui-font); color: var(--ujn-muted); }
.issue-form p { margin: .4rem 0 0; }
.issue-form .issue-error { font-weight: 600; color: var(--ujn-head); }
.issue-form :deep(.el-textarea__inner) { padding: .45rem .6rem; font: 400 16px/1.6 var(--ujn-ui-font); border-radius: var(--ujn-field); }
.issue-actions, .issue-filters, .issue-tabs, .issue-status, .issue-pager {
  display: flex; gap: .45rem; align-items: center; flex-wrap: wrap; font: .72rem/1.5 var(--ujn-ui-font);
}
.issue-actions a, .issue-filters a { display: inline-flex; align-items: center; min-height: 44px; font-size: .7rem; }
.issue-actions svg, .issue-filters svg { width: .78rem; height: .78rem; margin-left: .15rem; }
.issue-actions .el-button, .issue-pager .el-button, .issue-tabs .el-button { min-height: 44px; }
.issue-filters { scroll-margin-top: 5.7rem; justify-content: space-between; margin-bottom: .45rem; }
.issue-tabs { gap: .1rem; padding: .1rem; background: var(--ujn-border); border-radius: var(--ujn-edge); }
.issue-tabs .el-button { color: var(--ujn-ink); padding: .4rem .65rem; border: none; border-radius: var(--ujn-field); }
.issue-tabs .el-button[aria-selected=true] { color: var(--ujn-action); background: var(--ujn-surface); }
.issue-status { color: var(--ujn-muted); margin-top: .55rem; }
.issue-status:empty { display: none; }
#issue-results .gh-issues__list { padding-inline-start: 0; margin-inline: 0; }
.issue-status .el-button { min-height: 44px; }
.issue-pager { justify-content: center; gap: .8rem; }
@media(max-width: 440px) {
  .issue-form { padding: .7rem; }
  .issue-actions { justify-content: space-between; gap: .12rem; }
  .issue-actions .el-button { padding: 0 .54rem; }
}
@media(max-width: 371px) {
  .issue-actions > * { flex: 1 0 100%; justify-content: center; }
  .issue-tabs .el-button { padding-inline: .5rem; }
}
</style>
