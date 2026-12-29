<script setup>
import { computed, onMounted, ref, watchEffect } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import SiteIcon from './SiteIcon.vue';
import { listen, rootURL } from '../runtime.js';
import { listMemory } from '../list-memory.js';
import { readCatalog, matchService } from '../services.js';

const props = defineProps({ page: HTMLElement, nav: HTMLElement, saved: Object });
const sections = readCatalog(props.page, props.nav);
const choices = [{ id: '', title: '全部' }, ...sections];
// 直接在原四个工具入口旁提供收藏，外站与不属于当前部署的地址不写入本机记录。
const shortcuts = sections[0].items.flatMap(({ element }) => {
  const link = element.querySelector('a');
  const base = rootURL().href;
  if (!props.saved || !link.href.startsWith(base)) return [];
  const item = { path: link.href.slice(base.length), title: link.querySelector('strong')?.textContent.trim() };
  return props.saved.isBookmark(item) ? [{ element, item }] : [];
});
const stored = ref(new Set());
function updateSaved() {
  stored.value = new Set(props.saved.collection.read().map(item => item.path));
}
if (shortcuts.length) {
  updateSaved();
  listen(document, 'ujn-bookmarks', updateSaved);
  listen(document, 'ujn-restored', updateSaved);
  listen(window, 'storage', updateSaved);
}
const prior = listMemory(props.page, 'services', () => ({ query: query.value, area: area.value }));
const query = ref(prior?.query || '');
const area = ref(prior?.area || '');
const input = ref(null);
const results = computed(() => sections.map(section => ({
  section,
  hits: new Set(area.value && area.value !== section.id ? [] :
    section.items.filter(item => matchService(item.text, query.value))),
})));
const count = computed(() => results.value.reduce((total, group) => total + group.hits.size, 0));

function reset(focus = false) {
  query.value = '';
  area.value = '';
  if (focus) input.value.focus();
}
function revealTarget() {
  if (sections.some(section => '#' + section.id === location.hash)) reset();
}
listen(window, 'hashchange', revealTarget);
listen(window, 'ujn-fragment', revealTarget);
onMounted(() => { props.nav.hidden = true; });

// 仅更新是否显示，保持 Markdown 里的原始链接、标题、SVG 和深链接不变。
watchEffect(() => {
  for (const { section, hits } of results.value) {
    for (const block of section.blocks) block.toggleAttribute('data-service-hidden', !hits.size);
    for (const item of section.items) item.element.toggleAttribute('data-service-hidden', !hits.has(item));
  }
});
</script>

<template>
  <div class="service-catalog">
    <ElInput ref="input" v-model="query" :prefix-icon="Search" size="large" maxlength="80" clearable
             placeholder="搜服务，如约座、成绩单、一卡通" aria-label="搜索全部服务" @keydown.esc="reset()" />
    <div class="service-categories" role="group" aria-label="按类别筛选服务">
      <ElButton v-for="{ id, title } in choices" :key="id" text :aria-pressed="area === id" :data-category="id"
                @click="area = id">{{ title }}</ElButton>
    </div>
    <p role="status" :class="{ 'ujn-visually-hidden': !query && !area }">
      {{ count ? '找到 ' + count + ' 项服务' : '当前条件下没有匹配的服务。' }}
    </p>
    <div v-if="!count" class="service-retry">
      <ElButton text type="primary" @click="reset(true)">查看全部服务</ElButton>
      <ElButton v-if="query.trim()" type="primary" data-ujn-open-search :data-query="query.trim()"
                aria-haspopup="dialog" aria-controls="ujn-search">全站搜索</ElButton>
    </div>
  </div>
  <Teleport v-for="{ element, item } in shortcuts" :key="item.path" :to="element">
    <button type="button" class="service-save ujn-icon-button" :aria-pressed="stored.has(item.path)"
            :aria-label="'收藏' + item.title" :title="(stored.has(item.path) ? '取消收藏' : '收藏') + item.title"
            @click="saved.toggle(item)">
      <SiteIcon name="bookmark" />
    </button>
  </Teleport>
</template>

<style>
.ujn-page [data-service-hidden], .ujn-page .ujn-service-jumps[hidden] { display: none !important; }
.service-catalog { container-type: inline-size; margin-bottom: .9rem; font-family: var(--ujn-ui-font); }
.service-catalog .el-input__wrapper { background: var(--ujn-page-bg); min-height: 48px; }
.service-catalog .service-categories {
  display: grid;
  grid-template-columns: repeat(6, minmax(0,1fr));
  margin-block: .6rem 0;
  gap: .28rem;
}
.service-categories .el-button { height: 44px; padding: .42rem 0; font-size: .72rem; color: var(--ujn-muted); }
.ujn-page .service-categories .el-button:is(:hover,:focus-visible) { color: var(--ujn-action); background: var(--ujn-soft); }
.ujn-page .service-categories .el-button[aria-pressed="true"] { color: var(--ujn-action); background: var(--ujn-soft); box-shadow: inset 0 0 0 1px var(--ujn-ring); }
.ujn-page .service-catalog p { font-size: .7rem; color: var(--ujn-muted); margin: .55rem 0 0; }
.service-retry { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; margin-top: .5rem; }
@container (max-width: 29rem) {
  .service-catalog .service-categories { grid-template-columns: repeat(3, minmax(0,1fr)); }
}
@media (max-width: 600px) {
  .service-catalog .el-input__wrapper, .service-catalog .service-categories .el-button { background: var(--ujn-surface); }
  .service-catalog .service-categories .el-button { font-size: .69rem; }
  .service-catalog .el-input input.el-input__inner::placeholder { font-size: .7rem; }
}

.ujn-page .ujn-browse li:has(.service-save) { position: relative; }
.ujn-page .ujn-browse li:has(.service-save) a { margin-right: 46px; grid-template-columns: 2rem minmax(0,1fr); }
.ujn-page .ujn-browse li:has(.service-save) a::after { display: none; }
.ujn-page .ujn-browse .service-save {
  position: absolute; top: 50%; right: 0; width: 44px; height: 44px; transform: translateY(-50%);
  color: var(--ujn-muted); cursor: pointer; border-radius: var(--ujn-field);
}
.ujn-browse .service-save svg { width: 19px; height: 19px; }
.ujn-page .ujn-browse .service-save[aria-pressed=true] { color: var(--ujn-action); }
.ujn-browse .service-save[aria-pressed=true] svg { fill: currentColor; }
.ujn-page .ujn-browse .service-save:hover { background: var(--ujn-soft); }
.ujn-page:has(.service-catalog) .ujn-browse small { text-wrap: pretty; }
:root[data-ujn-theme] .service-categories .el-button { border-radius: var(--ujn-field); }
:root[data-ujn-theme=journal] .service-catalog .el-input__wrapper { background: none; border-block: 1px solid var(--ujn-head); box-shadow: none; border-radius: 0; }
:root[data-ujn-theme=journal] .service-catalog .el-input__wrapper.is-focus { outline: 2px solid var(--ujn-action); }
:root[data-ujn-theme=journal] .service-categories { margin: 0; border-bottom: 1px solid var(--ujn-border); }
:root[data-ujn-theme=journal] .service-categories .el-button { background: none; font-family: var(--ujn-title-font); font-weight: 700; }
:root[data-ujn-theme=journal] .service-categories .el-button[aria-pressed=true] { box-shadow: inset 0 -2px currentColor; }
:root[data-ujn-theme=journal] .ujn-page:has(.service-catalog) .ujn-browse ul { counter-reset: tool; }
:root[data-ujn-theme=journal] .ujn-page:has(.service-catalog) .ujn-browse li { counter-increment: tool; }
:root[data-ujn-theme=journal] .ujn-page:has(.service-catalog) .ujn-browse li .twemoji { display: none; }
:root[data-ujn-theme=journal] .ujn-page:has(.service-catalog) .ujn-browse li a::before {
  content: counter(tool, decimal-leading-zero); grid-row: 1 / 3; align-self: center;
  color: var(--ujn-action); font: italic 21px/1.3 Georgia,serif;
}
:root[data-ujn-theme=journal] .ujn-page:has(.service-catalog) .ujn-browse li strong { font: 700 18px/1.4 var(--ujn-title-font); }
:root[data-ujn-theme=sign] .service-catalog { background: var(--ujn-road); padding: 12px; }
:root[data-ujn-theme=sign] .service-catalog .el-input__wrapper {
  --el-input-text-color: #151718; --el-input-placeholder-color: #495350; --el-text-color-placeholder: #495350;
  background: white; border: 1px solid var(--ujn-black);
}
:root[data-ujn-theme=sign] .service-catalog .el-input :is(input.el-input__inner,.el-icon) { color: #151718; -webkit-text-fill-color: #151718; }
:root[data-ujn-theme=sign] .service-catalog .el-input input.el-input__inner::placeholder { color: #495350; -webkit-text-fill-color: #495350; }
:root[data-ujn-theme=sign] .service-catalog .service-categories .el-button { background: transparent; color: var(--ujn-black); font-weight: 650; }
:root[data-ujn-theme=sign] .service-catalog .service-categories .el-button[aria-pressed=true] { color: var(--ujn-road); background: var(--ujn-black); }
:root[data-ujn-theme=sign] .service-catalog p, :root[data-ujn-theme=sign] .service-retry .el-button.is-text { color: var(--ujn-black); }
:root[data-ujn-theme=clock] .service-catalog .el-input__wrapper { background: var(--ujn-panel); }
:root[data-ujn-theme=clock] .ujn-page .ujn-browse li .twemoji { background: none; color: var(--ujn-action); }
@media (max-width: 600px) {
  .ujn-page .ujn-browse:not(.club-guides) li:has(.service-save) a { grid-template-columns: 36px minmax(0,1fr); }
  .ujn-page .ujn-browse:not(.club-guides) li:has(.service-save) a small { font-size: 13px; text-wrap: pretty; }
  :root[data-ujn-theme] .ujn-page:has(.service-catalog) .ujn-browse ul {
    padding-inline: 0; border: none; border-radius: 0; background: none;
  }
  :root[data-ujn-theme] .ujn-page:has(.service-catalog) .ujn-browse li a { border: 0; padding-block: 14px; }
  :root[data-ujn-theme] .ujn-page:has(.service-catalog) .ujn-browse li { border-bottom: 1px solid var(--ujn-border); }
  :root[data-ujn-theme=journal] .ujn-page:has(.service-catalog) .ujn-browse li a { grid-template-columns: 28px minmax(0,1fr); }
  :root[data-ujn-theme=sign] .ujn-page:has(.service-catalog) .ujn-browse ul { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 0 12px; }
  :root[data-ujn-theme=sign] .ujn-page:has(.service-catalog) .ujn-browse li a {
    grid-template-columns: minmax(0,1fr); margin: 0; gap: 5px; align-content: start;
  }
  :root[data-ujn-theme=sign] .ujn-browse .service-save { top: 3px; right: 0; transform: none; }
  :root[data-ujn-theme=sign] .ujn-page:has(.service-catalog) .ujn-browse .twemoji { grid-row: 1; background: none; color: var(--ujn-ink); width: 25px; height: 25px; }
  :root[data-ujn-theme=sign] .ujn-page:has(.service-catalog) .ujn-browse small { grid-column: 1; }
  :root[data-ujn-theme=sign] .service-catalog { padding: 14px 14px 8px; }
}
</style>
