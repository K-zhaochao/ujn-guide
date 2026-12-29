<script setup>
import { computed, nextTick, ref, shallowRef } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import { listen, normalize, siteURL } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ saved: Object, dialog: HTMLElement });
const entries = shallowRef(props.saved.collection.read());
const search = ref(null);
const query = ref('');
const category = ref('');
const removed = shallowRef(null);
const list = ref(null);

const sections = {
  'site-guide': '地点', 'phone-book': '电话', 'green-book': '学业', tools: '工具',
  'school-calendar': '校历', rules: '规章', pets: '生活', clubs: '生活',
  'campus-life': '生活', 'hometown-groups': '生活',
};
const group = path => sections[path.split('/')[0]] || '其他';
const groups = computed(() => [...new Set(entries.value.map(item => group(item.path)))]);
const matches = computed(() => {
  const keys = normalize(query.value).split(/\s+/);
  return entries.value.filter(item => (!category.value || category.value === group(item.path)) &&
    keys.every(key => normalize(item.title + ' ' + group(item.path)).includes(key)));
});

function refresh() {
  entries.value = props.saved.collection.read();
  if (!groups.value.includes(category.value)) category.value = '';
  if (removed.value && entries.value.some(item => item.path === removed.value.item.path)) removed.value = null;
}

function reset() {
  query.value = '';
  category.value = '';
  removed.value = null;
  refresh();
}

async function remove(item, index) {
  removed.value = { item, index: entries.value.indexOf(item) };
  props.saved.toggle(item);
  await nextTick();
  const controls = list.value?.querySelectorAll('button');
  (controls?.[index] || controls?.[index - 1] || props.dialog.querySelector('[data-undo-saved]'))?.focus();
}

async function undo() {
  const { item, index } = removed.value;
  props.saved.restore(item, index);
  removed.value = null;
  await nextTick();
  const position = matches.value.findIndex(entry => entry.path === item.path);
  (list.value?.querySelectorAll('a')[position] || search.value)?.focus();
}

listen(document, 'ujn-bookmarks', refresh);
listen(props.dialog, 'ujn-open-bookmarks', reset);
</script>

<template>
  <p data-saved-hint>{{ entries.length ? '共 ' + entries.length + ' 条 · 只保存在此浏览器' :
    '还没有收藏。打开一篇指南或一个地点，轻触书签即可保存。' }}</p>
  <ElInput v-show="entries.length" ref="search" v-model="query" :prefix-icon="Search" maxlength="80"
           aria-label="筛选收藏" placeholder="搜索收藏的地点、电话或指南" clearable />
  <div v-if="groups.length > 1" class="bookmark-groups" role="group" aria-label="收藏分类">
    <ElButton v-for="name in ['', ...groups]" :key="name" text :bg="category === name"
              :aria-pressed="category === name" @click="category = name">{{ name || '全部' }}</ElButton>
  </div>
  <div v-if="removed" class="bookmark-undo">
    <span>已移除「{{ removed.item.title }}」</span>
    <ElButton text type="primary" data-undo-saved @click="undo">撤销</ElButton>
  </div>
  <ul ref="list" data-saved-list>
    <li v-for="(item, index) in matches" :key="item.path">
      <a :href="siteURL(item.path)"><SiteIcon name="bookmark" /><span>{{ item.title }}</span></a>
      <button class="ujn-icon-button" type="button" :title="'移除 ' + item.title" :aria-label="'移除 ' + item.title"
              @click="remove(item, index)"><SiteIcon name="close" /></button>
    </li>
  </ul>
  <p role="status" data-saved-message>{{ entries.length && !matches.length ? '没有匹配的收藏，换个关键词试试。' : '' }}</p>
</template>

<style>
.ujn-saved__body .el-input { margin: .7rem 0 .35rem; }
.ujn-saved__body .bookmark-groups { display: flex; flex-wrap: wrap; gap: .2rem; margin-bottom: .35rem; }
.ujn-saved__body .bookmark-groups button { padding: .25rem .65rem; height: 38px; font-size: .7rem; }
.ujn-saved__body .bookmark-groups [aria-pressed="true"] { color: var(--ujn-action); background: var(--ujn-soft); }
.ujn-saved__body li a { min-width: 0; min-height: 48px; }
.ujn-saved__body li a span { min-width: 0; }
.bookmark-undo {
  display: flex;
  align-items: center;
  gap: .5rem;
  padding-left: .72rem;
  border-radius: var(--ujn-edge);
  color: var(--ujn-muted);
  background: var(--ujn-soft);
  margin-block: .4rem;
  font-size: .7rem;
}
.bookmark-undo span { flex: 1; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; }
.ujn-saved [data-saved-message]:not(:empty) { padding-block: .55rem; }
</style>
