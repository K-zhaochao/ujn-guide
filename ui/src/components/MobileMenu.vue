<script setup>
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import SiteIcon from './SiteIcon.vue';
import { listen, normalize, siteURL } from '../runtime.js';

const { drawer, model, logo } = defineProps({ drawer: HTMLInputElement, model: Object, logo: Object });
const stack = shallowRef([]);
const query = ref('');
const list = ref(null);
const back = ref(null);
const parent = computed(() => stack.value.at(-1)?.row);
const words = computed(() => normalize(query.value).split(/\s+/).filter(Boolean));
const filtering = computed(() => words.value.length > 0);
const rows = computed(() => {
  if (!filtering.value) return parent.value?.children || model.entries;
  const hits = model.all.filter(row => words.value.every(word => row.keywords.includes(word)));
  const rank = row => Number(words.value.some(word => !row.label.includes(word))) + Number(!row.label.startsWith(words.value[0]));
  return hits.sort((a, b) => rank(a) - rank(b));
});
const art = siteURL('assets/images/services.svg');
const marks = { 首页: '#ujn-i-home', 地点通: '#ujn-i-place', 绿皮书: art + '#library', 电话大全: art + '#phone',
  校园生活: art + '#clubs', 宠物收集录: art + '#pets', 规章制度: art + '#rules', 反馈与贡献: art + '#support',
  最近更新: '#ujn-i-clock' };

function close() {
  if (drawer.checked) drawer.click();
}
listen(drawer, 'change', () => {
  if (drawer.checked) return;
  query.value = '';
  stack.value = [];
  list.value.scrollTop = 0;
});
watch(query, () => { list.value.scrollTop = 0; });
async function enter(row) {
  stack.value = [...stack.value, { row, scroll: list.value.scrollTop }];
  await nextTick();
  list.value.scrollTop = 0;
  back.value?.$el.focus({ preventScroll: true });
}
async function up() {
  const previous = stack.value.at(-1);
  if (!previous) return;
  stack.value = stack.value.slice(0, -1);
  query.value = '';
  await nextTick();
  list.value.scrollTop = previous.scroll;
  list.value.querySelector('[data-menu-expand="' + previous.row.key + '"]')?.focus({ preventScroll: true });
}
function submit(event) {
  if (event.isComposing || !filtering.value) return;
  event.preventDefault();
  list.value.querySelector('a, button')?.focus();
}
</script>

<template>
  <div class="menu-brand">
    <a :href="logo.href" @click.exact="close"><img :src="logo.src" alt="" width="36" height="36">{{ logo.title }}</a>
    <ElButton text aria-label="关闭网站导航" @click="close"><SiteIcon name="close" /></ElButton>
  </div>
  <div class="menu-find">
    <ElInput v-model="query" type="search" aria-label="筛选网站导航" placeholder="查找栏目、页面或工具"
             :prefix-icon="Search" clearable autocomplete="off" maxlength="72" enterkeyhint="search" @keydown.enter="submit" />
  </div>
  <div v-if="parent && !filtering" class="menu-parent">
    <ElButton ref="back" text data-menu-back aria-label="返回上一级" @click="up"><SiteIcon name="chevron" /></ElButton>
    <a v-if="parent.href" :href="parent.href" @click.exact="close">{{ parent.title }}<span>概览</span></a>
    <span v-else>{{ parent.title }}</span>
  </div>
  <div v-if="filtering" class="menu-count" role="status">
    {{ rows.length ? '找到 ' + rows.length + ' 个页面' : '没有匹配的页面' }}
  </div>
  <div ref="list" class="menu-scroll">
    <ul class="menu-tree">
      <li v-for="item in rows" :key="item.key" :class="{ 'in-section': item.active && !filtering }">
        <a v-if="item.href" :href="item.href" :target="item.target" :rel="item.target ? 'noopener noreferrer' : undefined"
           :aria-current="item.current ? 'page' : undefined" @click.exact="close">
          <svg v-if="!parent && !filtering && marks[item.title]" class="ujn-icon" aria-hidden="true" viewBox="0 0 24 24">
            <use :xlink:href="marks[item.title]" />
          </svg>
          <span>{{ item.title }}<small v-if="filtering && item.path">{{ item.path }}</small></span>
        </a>
        <ElButton v-if="item.children.length && !filtering" text :data-menu-expand="item.key"
                  :class="{ group: !item.href }" :aria-label="'展开' + item.title + '子目录'" @click="enter(item)">
          <template v-if="!item.href">{{ item.title }}</template>
          <SiteIcon name="chevron" />
        </ElButton>
      </li>
    </ul>
    <ElButton v-if="filtering" text class="menu-full" data-ujn-open-search :data-query="query.trim()" @click="close">
      <SiteIcon name="search" />搜索全部正文
    </ElButton>
    <div v-else-if="!parent" class="menu-tools">
      <strong>校园工具</strong>
      <div>
        <a v-for="tool in model.tools" :key="tool.href" :href="tool.href" @click.exact="close">{{ tool.title }}</a>
      </div>
    </div>
  </div>
</template>

<style>
[data-menu-body] { display: none; }
@media (max-width: 76.234375em) {
  :root { --menu-width: min(90vw, 378px); }
  .md-sidebar--primary:has([data-campus-component=MobileMenu]) {
    width: var(--menu-width); left: calc(0px - var(--menu-width)); background: var(--ujn-surface);
  }
  [data-md-toggle=drawer]:checked ~ .md-container .md-sidebar--primary:has([data-campus-component=MobileMenu]) {
    transform: translateX(100%); box-shadow: 8px 0 32px #05172b24;
  }
  .md-nav--primary:has(> [data-campus-component=MobileMenu]) > :not([data-menu-body]) { display: none; }
  .md-nav--primary > [data-campus-component=MobileMenu] {
    display: flex; flex-direction: column; width: 100%; height: 100%; padding-left: env(safe-area-inset-left);
    background: var(--ujn-surface); font: 500 16px/1.45 var(--ujn-ui-font); color: var(--ujn-ink);
  }
}
</style>
<style scoped>
.menu-brand, .menu-brand a, .menu-parent, .menu-parent a, .menu-tree li, .menu-tree a { display: flex; align-items: center; }
.menu-brand { padding: max(.58rem, env(safe-area-inset-top)) .6rem .38rem .88rem; justify-content: space-between; }
.menu-brand a { color: var(--ujn-head); font-size: .9rem; font-weight: 720; min-height: 48px; gap: .52rem; }
.menu-brand img { background: white; width: 36px; height: 36px; border-radius: 50%; }
.el-button.is-text { min-width: 46px; min-height: 46px; padding: .35rem; border-radius: var(--ujn-field); color: var(--ujn-muted); }
.el-button .ujn-icon { width: 20px; height: 20px; }
.menu-find { margin: .18rem .88rem .58rem; }
.menu-parent { gap: .12rem; padding: 0 .45rem 0 .32rem; font-size: .82rem; font-weight: 650; }
.menu-parent a { min-height: 46px; justify-content: space-between; flex: 1; gap: .5rem; color: var(--ujn-head); }
.menu-parent a span { color: var(--ujn-action); font-size: .68rem; flex: none; padding: 0 .48rem; }
.menu-parent .ujn-icon { transform: rotate(180deg); }
.menu-count { padding: 0 .9rem .45rem; font-size: .7rem; color: var(--ujn-muted); }
.menu-scroll { min-height: 0; flex: 1 1 auto; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; padding: 0 .45rem max(.85rem, env(safe-area-inset-bottom)); }
.menu-tree { margin: 0; padding: 0; list-style: none; }
.menu-tree li { min-height: 49px; gap: .25rem; border-radius: var(--ujn-field); }
.menu-tree .in-section { background: var(--ujn-soft); }
.menu-tree a { align-self: stretch; min-width: 0; flex: 1; padding: .55rem .53rem; gap: .68rem; color: var(--ujn-ink); overflow-wrap: anywhere; }
.menu-tree a[aria-current], .menu-tree .in-section a, .menu-tree a:hover { color: var(--ujn-action); font-weight: 650; }
.menu-tree a svg { flex: none; width: 22px; height: 22px; color: var(--ujn-action); }
.menu-tree small { display: block; margin-top: .12rem; font-size: .68rem; line-height: 1.45; color: var(--ujn-muted); }
.menu-tree .group { width: 100%; font-size: 16px; padding: .4rem .55rem; white-space: normal; height: auto; line-height: 1.45; color: var(--ujn-ink); text-align: left; }
.menu-tree .group :deep(> span) { display: flex; width: 100%; justify-content: space-between; gap: .2rem; }
.menu-tree .group .ujn-icon { flex: none; color: var(--ujn-muted); }
.menu-tools { border-top: 1px solid var(--ujn-border); padding: .8rem .46rem 0; margin-top: .5rem; }
.menu-tools strong { font-size: .69rem; color: var(--ujn-muted); }
.menu-tools div { display: grid; grid-template-columns: repeat(2, 1fr); column-gap: .4rem; margin-top: .3rem; }
.menu-tools a { display: flex; align-items: center; min-height: 45px; color: var(--ujn-ink); font-size: .75rem; }
.menu-scroll .menu-full { color: var(--ujn-action); width: 100%; background: var(--ujn-soft); margin-top: .45rem; }
.menu-full .ujn-icon { margin-right: .38rem; }
</style>
