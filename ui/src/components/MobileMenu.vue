<script setup>
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import { directoryURL } from '../return-link.js';
import SiteIcon from './SiteIcon.vue';
import { listen, normalize, siteURL } from '../runtime.js';

const { drawer, model, logo } = defineProps({ drawer: HTMLInputElement, model: Object, logo: Object });
const parent = shallowRef(null);
let originScroll = 0;
const category = ref('');
const query = ref('');
const list = ref(null);
const back = ref(null);
// 只展开一级栏目。学院已有可筛选的总览，本页章节有独立目录，完整条目仍可搜索。
function flatten(entries) {
  return entries.flatMap(row => {
    const first = row.children[0];
    if (!row.href && first?.href && first.title === row.title + '总览') return [first];
    if (row.current && first?.href?.includes('#')) return [row];
    return [row, ...flatten(row.children)];
  });
}
const section = computed(() => flatten(parent.value?.children || []));
const categories = computed(() => {
  if (section.value.length < 12) return [];
  const choices = parent.value.children.filter(item => item.children.length);
  return choices.length > 1 ? choices : [];
});
const selected = computed(() => categories.value.find(item => item.key === category.value));
const sectionLink = computed(() => selected.value?.href ? selected.value : parent.value);
const words = computed(() => normalize(query.value).split(/\s+/).filter(Boolean));
const filtering = computed(() => words.value.length > 0);
const building = /^第\d+教学楼/;
// 让分组在手机上全部可见。短标签只用于按钮，列表和检索保留原名。
const shortGroup = {
  应征入伍指南: '应征入伍', 转专业指南: '转专业', '奖助&评优政策指南': '奖助评优', 共青团员须知: '团员事务',
};
const groupLabel = title => shortGroup[title] || title.replace(/管理规定$/, '管理');
function label(item) {
  if (filtering.value || !parent.value) return item.title;
  const name = item.title.replace(/^(第\d+教学楼)（.*）$/, '$1');
  const prefix = selected.value?.title + ' · ';
  return name.startsWith(prefix) ? name.slice(prefix.length) : name;
}
const rows = computed(() => {
  if (!filtering.value) {
    if (selected.value) return flatten(selected.value.children);
    if (!parent.value) return model.entries;
    return section.value.filter(item => !categories.value.includes(item) || directoryURL(item.href) === item.href);
  }
  const hits = model.all.filter(row => words.value.every(word => row.keywords.includes(word)));
  const rank = row => Number(words.value.some(word => !row.label.includes(word))) + Number(!row.label.startsWith(words.value[0]));
  return hits.sort((a, b) => rank(a) - rank(b));
});
const art = siteURL('assets/images/services.svg');
const marks = { 首页: '#ujn-i-home', 地点通: '#ujn-i-place', 绿皮书: art + '#library', 电话大全: art + '#phone',
  校园生活: art + '#clubs', 宠物收集录: art + '#pets', 规章制度: art + '#rules', 反馈与贡献: art + '#support',
  最近更新: '#ujn-i-clock', 全部服务: '#ujn-i-tools' };

function close() {
  if (drawer.checked) drawer.click();
}
listen(drawer, 'change', () => {
  if (drawer.checked) return;
  query.value = '';
  parent.value = null;
  category.value = '';
  list.value.scrollTop = 0;
});
watch([query, category], () => { list.value.scrollTop = 0; });
async function enter(row) {
  originScroll = list.value.scrollTop;
  parent.value = row;
  await nextTick();
  list.value.scrollTop = 0;
  back.value?.$el.focus({ preventScroll: true });
}
async function up() {
  const previous = parent.value;
  if (!previous) return;
  parent.value = null;
  category.value = '';
  query.value = '';
  await nextTick();
  list.value.scrollTop = originScroll;
  list.value.querySelector('[data-menu-expand="' + previous.key + '"]')?.focus({ preventScroll: true });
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
    <ElButton ref="back" text data-menu-back aria-label="返回全部栏目" @click="up"><SiteIcon name="chevron" />全部栏目</ElButton>
    <a v-if="sectionLink.href" :href="directoryURL(sectionLink.href)" @click.exact="close">
      {{ sectionLink.title }}<SiteIcon name="chevron" />
    </a>
    <span v-else>{{ parent.title }}</span>
  </div>
  <div v-if="!filtering && categories.length" class="menu-categories" role="group" :aria-label="parent.title + '分组'">
    <button type="button" :aria-pressed="!category" @click="category = ''">全部</button>
    <button v-for="item of categories" :key="item.key" type="button" :aria-pressed="category === item.key"
            :title="item.title" @click="category = item.key">{{ groupLabel(item.title) }}</button>
  </div>
  <div v-if="filtering" class="menu-count" role="status">
    {{ rows.length ? '找到 ' + rows.length + ' 个页面' : '没有匹配的页面' }}
  </div>
  <div ref="list" class="menu-scroll">
    <ul class="menu-tree">
      <li v-for="item in rows" :key="item.key" :class="{ 'in-section': item.active && !filtering && item.href,
          'menu-heading': parent && !item.href, 'menu-building': !filtering && building.test(item.title) }">
        <a v-if="item.href" :href="directoryURL(item.href)" :target="item.target" :rel="item.target ? 'noopener noreferrer' : undefined"
           :aria-current="item.current ? 'page' : undefined" :aria-label="label(item) !== item.title ? item.title : undefined" @click.exact="close">
          <svg v-if="!parent && !filtering && marks[item.title]" class="ujn-icon" aria-hidden="true" viewBox="0 0 24 24">
            <use :xlink:href="marks[item.title]" />
          </svg>
          <span>{{ label(item) }}<small v-if="filtering && item.path">{{ item.path }}</small></span>
        </a>
        <strong v-else-if="parent">{{ label(item) }}</strong>
        <ElButton v-if="!parent && item.children.length && !filtering" text :data-menu-expand="item.key"
                  :class="{ group: !item.href }" :aria-label="'展开' + item.title + '子目录'" @click="enter(item)">
          <template v-if="!item.href">{{ item.title }}</template>
          <SiteIcon name="chevron" />
        </ElButton>
      </li>
    </ul>
    <ElButton v-if="filtering" text class="menu-full" data-ujn-open-search :data-query="query.trim()" @click="close">
      <SiteIcon name="search" />搜索全部正文
    </ElButton>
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
.menu-parent a { min-height: 46px; justify-content: flex-end; flex: 1; gap: .28rem; color: var(--ujn-head); }
.menu-parent a .ujn-icon { width: .76rem; height: .76rem; }
.menu-parent .el-button { padding-inline: .48rem .62rem; font-size: .7rem; }
.menu-parent .el-button .ujn-icon { transform: rotate(180deg); margin-right: .26rem; }
.menu-categories { display: flex; flex: none; gap: .26rem; overflow: auto; scrollbar-width: thin; padding: 0 .68rem .26rem; }
.menu-categories button {
  flex: 1 0 auto; min-height: 44px; padding: .2rem .64rem; color: var(--ujn-head);
  background: var(--ujn-soft); font-size: .72rem; border-radius: var(--ujn-field);
}
.menu-categories button[aria-pressed=true] { font-weight: 650; color: var(--ujn-on-selected); background: var(--ujn-selected); }
@media (min-height: 460px) {
  .menu-categories:has(:nth-child(4)) {
    display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 4px;
  }
  .menu-categories:has(:nth-child(7):last-child) { grid-template-columns: 44px repeat(3,minmax(0,1fr)); }
  .menu-categories:has(:nth-child(7):last-child) button:first-child { grid-row: span 2; }
  .menu-categories:has(:nth-child(4)) button { padding-inline: 1px; font-size: clamp(13px,3.7vw,15px); }
}
.menu-scroll .menu-tree .menu-heading {
  align-items: end; padding: .58rem .52rem .24rem; min-height: 40px; font-size: .68rem;
  color: var(--ujn-muted); pointer-events: none;
}
.menu-count { padding: 0 .9rem .45rem; font-size: .7rem; color: var(--ujn-muted); }
.menu-scroll { min-height: 0; flex: 1 1 auto; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; padding: 0 .45rem max(.85rem, env(safe-area-inset-bottom)); }
.menu-tree { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); margin: 0; padding: 0; list-style: none; }
.menu-tree li:not(.menu-building) { grid-column: 1 / -1; }
.menu-tree li { min-height: 49px; gap: .25rem; border-radius: var(--ujn-field); }
.menu-tree .in-section { background: var(--ujn-soft); }
.menu-tree a { align-self: stretch; min-width: 0; flex: 1; padding: .55rem .53rem; gap: .68rem; color: var(--ujn-ink); overflow-wrap: anywhere; }
.menu-tree a[aria-current], .menu-tree .in-section a, .menu-tree a:hover { color: var(--ujn-action); font-weight: 650; }
.menu-tree a svg { flex: none; width: 22px; height: 22px; color: var(--ujn-action); }
.menu-tree small { display: block; margin-top: .12rem; font-size: .68rem; line-height: 1.45; color: var(--ujn-muted); }
.menu-tree .group { width: 100%; font-size: 16px; padding: .4rem .55rem; white-space: normal; height: auto; line-height: 1.45; color: var(--ujn-ink); text-align: left; }
.menu-tree .group :deep(> span) { display: flex; width: 100%; justify-content: space-between; gap: .2rem; }
.menu-tree .group .ujn-icon { flex: none; color: var(--ujn-muted); }
.menu-scroll .menu-full { color: var(--ujn-action); width: 100%; background: var(--ujn-soft); margin-top: .45rem; }
.menu-full .ujn-icon { margin-right: .38rem; }
</style>
