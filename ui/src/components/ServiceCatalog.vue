<script setup>
import { computed, onMounted, ref, watchEffect } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import { listen } from '../runtime.js';
import { listMemory } from '../list-memory.js';
import { readCatalog, matchService } from '../services.js';

const props = defineProps({ page: HTMLElement, nav: HTMLElement });
const sections = readCatalog(props.page, props.nav);
const choices = [{ id: '', title: '全部' }, ...sections];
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
</style>
