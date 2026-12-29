<script setup>
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue';
import { ElButton, ElIcon, ElInput } from 'element-plus';
import { ArrowDown, Basketball, Cpu, Flag, Reading, Search, Service } from '@element-plus/icons-vue';
import { listen } from '../runtime.js';
import { listMemory } from '../list-memory.js';
import { useSwitchSwipe } from '../swipe.js';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ rows: Array, api: Object, saved: Object, archive: String, host: HTMLElement });
const { strip, keys } = useSwitchSwipe();
const campuses = ['', ...new Set(props.rows.flatMap(row => row.entries.map(entry => entry.campus)))];
const groups = ['', ...new Set(props.rows.flatMap(row => row.entries.map(entry => entry.group)))];
const icons = { 理论学习类: Reading, 志愿服务类: Service, 科技创新类: Cpu, 兴趣爱好类: Basketball };
const step = 12;
const input = ref(null);
const list = ref(null);
const prior = listMemory(props.host, 'clubs', () => ({
  query: query.value, group: group.value, campus: campus.value, limit: limit.value, saved: savedOnly.value,
}));
const query = ref(prior?.query || '');
const group = ref(prior?.group || '');
const campus = ref(prior?.campus || '');
const selected = ref('');
const limit = ref(prior?.limit || step);
const savedOnly = ref(prior?.saved || false);
const bookmark = row => ({ path: 'clubs/#' + row.id, title: row.name + ' · 社团与组织' });
const read = () => new Set(props.saved.collection.read().map(entry => entry.path));
const savedPaths = shallowRef(read());
const active = row => savedPaths.value.has(bookmark(row).path);
const shortName = row => row.name.replace(/^济南大学/, '');
const hits = computed(() => {
  const rows = savedOnly.value ? props.rows.filter(active) : props.rows;
  if (selected.value) return rows.filter(row => row.id === selected.value);
  return props.api.match(rows, { query: query.value, campus: campus.value, group: group.value });
});
const count = computed(() => hits.value.reduce((sum, row) => sum + row.entries.length, 0));
const introduction = computed(() => !savedOnly.value && props.api.introduction(query.value));
const filtered = computed(() => query.value || campus.value || group.value || savedOnly.value);
const remaining = computed(() => hits.value.length - limit.value);

function clear() {
  query.value = group.value = campus.value = selected.value = '';
  savedOnly.value = false;
  limit.value = step;
}

function change() {
  limit.value = step;
  selected.value = '';
  // 书签和搜索命中用的旧锚点不能代表修改后的筛选，也不把输入框中的文字写进浏览历史。
  if (/^#(?:club-[a-f0-9]{12}$|find=)/.test(location.hash)) {
    history.replaceState(history.state, '', location.pathname + location.search);
  }
  showInput();
}

function reset() {
  clear();
  change();
  input.value.focus();
}

function showInput() {
  // 看过列表下方再修改关键词，浏览器只保证光标在视口内，可能恰好被固定页头盖住。
  nextTick(() => {
    const field = input.value?.$el;
    if (!field?.isConnected) return;
    const bounds = field.getBoundingClientRect();
    if (bounds.top < 80 || bounds.bottom > window.innerHeight - 100) {
      field.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  });
}

async function reveal() {
  const id = location.hash.slice(1);
  const focus = props.rows.find(row => row.id === id);
  if (!focus && !id.startsWith('find=')) return;
  clear();
  selected.value = focus?.id || '';
  query.value = focus ? shortName(focus) : (new URLSearchParams(id).get('find') || '').slice(0, 80);
  await nextTick();
  const target = list.value?.firstElementChild || input.value?.$el;
  if (!target?.isConnected || document.body.hasAttribute('data-md-scrolllock')) return;
  const bounds = target.getBoundingClientRect();
  if (bounds.top < 80 || bounds.bottom > innerHeight - 80) {
    if (focus) target.scrollIntoView({ block: 'center' });
    else input.value?.$el.scrollIntoView({ block: 'start' });
  }
}

async function more() {
  const first = limit.value;
  limit.value += step;
  await nextTick();
  list.value?.children[first]?.querySelector('a')?.focus();
}

listen(document, 'ujn-bookmarks', () => { savedPaths.value = read(); });
listen(window, 'hashchange', reveal);
listen(window, 'ujn-fragment', reveal);
onMounted(reveal);
</script>

<template>
  <div class="club-finder">
    <ElInput ref="input" v-model="query" aria-label="在社团与组织中搜索" size="large" maxlength="80"
             clearable :prefix-icon="Search" placeholder="搜兴趣，如羽毛球、摄影、桌游"
             @focus="showInput" @input="change" @keydown.esc="reset" />
    <div ref="strip" class="club-campus" role="group" aria-label="按原汇总校区筛选" @keydown="keys">
      <ElButton v-for="name in campuses" :key="name" text :aria-pressed="campus === name"
                @click="campus = name; change()">{{ name || '全部校区' }}</ElButton>
    </div>
    <div class="club-groups" role="group" aria-label="按社团类别筛选">
      <ElButton v-for="name in groups" :key="name" text :aria-pressed="group === name"
                @click="group = name; change()">
        {{ name === '校级学生组织' ? '校级组织' : name.replace(/类$/, '') || '全部类别' }}
      </ElButton>
    </div>
    <div class="club-summary">
      <span role="status">{{ hits.length }} 个名称 · {{ count }} 条记录</span>
      <ElButton text :aria-pressed="savedOnly" @click="savedOnly = !savedOnly; change()">
        <SiteIcon name="bookmark" />只看收藏
      </ElButton>
    </div>
    <a v-if="introduction" class="club-intro" :href="introduction.url">
      <span>站内另有介绍</span>{{ introduction.title }} →
    </a>
    <div v-if="!hits.length" class="club-empty">
      <p v-if="savedOnly">当前条件下没有已收藏的条目。</p>
      <p v-else>原汇总没有匹配的记录。可以删去校区或简称再试。</p>
      <ElButton text type="primary" @click="reset">清除筛选</ElButton>
      <ElButton v-if="query.trim()" type="primary" data-ujn-open-search :data-query="query.trim()"
                aria-haspopup="dialog" aria-controls="ujn-search">全站搜索</ElButton>
    </div>
    <ul v-else ref="list" class="club-matches" aria-label="原汇总查询结果">
      <li v-for="row in hits.slice(0, limit)" :id="row.id" :key="row.id" :class="{ selected: row.id === selected }">
        <ElIcon aria-hidden="true" :data-kind="row.entries[0].group">
          <component :is="icons[row.entries[0].group] || Flag" />
        </ElIcon>
        <div class="club-label">
          <strong>{{ shortName(row) }}</strong>
          <a v-for="item in row.entries" :key="item.anchor" :href="archive + '#' + item.anchor"
             :aria-label="item.campus + ' · ' + item.group + '，查看' + row.name + '的原始记录'">
            {{ item.campus }} · {{ item.group }} <span aria-hidden="true">→</span>
          </a>
        </div>
        <ElButton class="club-bookmark" text :aria-pressed="active(row)"
                  :aria-label="(active(row) ? '取消收藏' : '收藏') + shortName(row)" @click="saved.toggle(bookmark(row))">
          <SiteIcon name="bookmark" />
        </ElButton>
      </li>
    </ul>
    <div v-if="hits.length && (remaining > 0 || filtered)" class="club-actions">
      <ElButton v-if="remaining > 0" plain type="primary" @click="more">
        再看 {{ Math.min(step, remaining) }} 个<ElIcon><ArrowDown /></ElIcon>
      </ElButton>
      <ElButton v-if="filtered" text type="primary" @click="reset">清除筛选</ElButton>
    </div>
  </div>
</template>

<style>
.club-finder {
  container-type: inline-size;
  font: 450 .73rem/1.5 var(--ujn-ui-font);
  color: var(--ujn-muted);
  margin-block: .68rem 1.2rem;
}
.club-finder .el-input__wrapper { min-height: 48px; }
.club-finder .el-input { scroll-margin-block: 4.25rem; }
.club-finder :is(.club-campus,.club-groups) { display: grid; gap: .25rem; margin-top: .5rem; }
.club-finder .club-campus {
  touch-action: pan-y pinch-zoom;
  grid-template-columns: repeat(3,minmax(0,1fr));
  padding: .18rem;
  border-radius: var(--ujn-edge);
  background: color-mix(in srgb,var(--ujn-muted) 9%,transparent);
}
.club-finder .club-groups { grid-template-columns: repeat(6,minmax(0,1fr)); }
.club-finder :is(.club-campus,.club-groups,.club-summary) .el-button { min-height: 44px; padding: 0; font-size: .72rem; color: var(--ujn-muted); }
.club-finder :is(.club-campus,.club-groups,.club-summary) .el-button:is([aria-pressed=true],:hover) {
  color: var(--ujn-action);
  background: var(--ujn-soft);
}
.club-finder .club-campus .el-button[aria-pressed=true] { background: var(--ujn-surface); box-shadow: 0 1px 6px #16377919; }
.club-finder .club-groups .el-button[aria-pressed=true] { box-shadow: inset 0 0 0 1px var(--ujn-ring); }
.club-summary, .club-actions { display: flex; flex-wrap: wrap; gap: .35rem; align-items: center; }
.club-summary { justify-content: space-between; margin: .4rem 0; font-size: .7rem; }
.club-finder .club-summary .el-button { padding: 0 .4rem; }
.club-summary .ujn-icon { width: .9rem; height: .9rem; margin-right: .3rem; }
.club-finder [aria-pressed="true"] .ujn-icon { fill: currentColor; }
.club-intro { display: flex; align-items: center; flex-wrap: wrap; gap: .35rem; margin-bottom: .55rem;
  padding: .5rem .75rem; min-height: 48px; border-radius: var(--ujn-edge); background: var(--ujn-soft); font-weight: 600; }
.club-intro span { color: var(--ujn-muted); font-size: .68rem; }
.ujn-page .club-finder ul.club-matches {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: .5rem;
  list-style: none;
  padding: 0;
  margin: 0;
}
.ujn-page .club-finder ul.club-matches > li {
  display: grid;
  grid-template-columns: 1.95rem minmax(0,1fr) 44px;
  align-items: center;
  gap: .6rem;
  margin: 0;
  padding: .7rem .4rem .62rem .78rem;
  border-radius: var(--ujn-edge);
  border: 1px solid var(--ujn-border);
  background: var(--ujn-surface);
  scroll-margin: 5rem 0;
}
.ujn-page .club-matches > li:is(:hover,.selected,:target) { border-color: var(--ujn-ring); }
.club-matches .el-icon[data-kind] {
  width: 1.95rem;
  height: 1.95rem;
  border-radius: var(--ujn-edge);
  font-size: 1.05rem;
  color: var(--ujn-action);
  background: var(--ujn-soft);
}
.club-matches .el-icon:is([data-kind="志愿服务类"],[data-kind="科技创新类"]) {
  color: var(--ujn-teal);
  background: color-mix(in srgb,var(--ujn-teal) 11%,transparent);
}
.club-label strong { display: block; font-size: .78rem; color: var(--ujn-head); overflow-wrap: anywhere; }
.ujn-page .club-label a {
  display: flex;
  align-items: center;
  gap: .38rem;
  min-height: 29px;
  width: fit-content;
  font-size: .68rem;
  color: var(--ujn-muted);
}
.club-label a span, .ujn-page .club-label a:is(:hover,:focus-visible) { color: var(--ujn-action); }
.club-finder .club-bookmark { padding: 0; width: 44px; color: var(--ujn-muted); }
.club-finder .club-bookmark[aria-pressed=true] { color: var(--ujn-action); }
.club-actions { margin-top: .85rem; justify-content: center; }
.club-actions .el-icon { margin-left: .35rem; }
.club-empty { padding: .7rem .38rem 1rem; border: 1px dashed var(--ujn-border); border-radius: var(--ujn-edge); text-align: center; }
.ujn-page .club-empty p { margin: .25rem auto .7rem; }
@container (max-width: 36rem) {
  .ujn-page .club-finder ul.club-matches { grid-template-columns: minmax(0,1fr); }
  .club-finder .club-groups { grid-template-columns: repeat(3,minmax(0,1fr)); }
  .club-finder .el-input input.el-input__inner::placeholder { font-size: .7rem; }
  .club-finder .club-groups .el-button, .club-finder .el-input__wrapper { background: var(--ujn-surface); }
}
@container (max-width: 16rem) {
  .ujn-page .club-matches > li { gap: .35rem; padding-left: .42rem; }
  .club-finder .el-input input.el-input__inner::placeholder { font-size: .64rem; }
}
</style>
