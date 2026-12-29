<script setup>
import { ref, shallowRef } from 'vue';
import { ElButton } from 'element-plus';
import { listen, siteURL } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';

const { quick, saved, search } = defineProps({ quick: Object, saved: Object, search: HTMLInputElement });
const showingSaved = ref(false);
const services = shallowRef([]);
const favorites = shallowRef([]);
const sprite = siteURL('assets/images/services.svg');
function refresh() {
  showingSaved.value = false;
  services.value = [...quick.selection(), 'all'].map(id => ({ id, ...quick.service(id) }));
  favorites.value = [];
}
function chooseSaved() {
  favorites.value = saved.collection.read();
  showingSaved.value = true;
}
refresh();
listen(search, 'change', refresh);
listen(document, 'ujn-bookmarks', () => {
  if (showingSaved.value && search.checked) chooseSaved();
});
</script>

<template>
  <div class="start-options" role="group" aria-label="直接打开">
    <ElButton text :aria-pressed="!showingSaved" @click="showingSaved = false">常用服务</ElButton>
    <ElButton text :aria-pressed="showingSaved" @click="chooseSaved">我的收藏</ElButton>
  </div>
  <div v-if="!showingSaved" class="start-grid">
    <a v-for="item in services" :key="item.id" :href="item.url.href" :aria-label="item.label"
       :target="item.external ? '_blank' : undefined" :rel="item.external ? 'noopener noreferrer' : undefined">
      <svg class="ujn-icon" aria-hidden="true" viewBox="0 0 24 24"><use :xlink:href="sprite + '#' + item.id" /></svg>
      {{ item.name }}{{ item.external ? ' ↗' : '' }}
    </a>
  </div>
  <div v-else class="start-saved">
    <a v-for="item in favorites" :key="item.path" :href="siteURL(item.path)">
      <SiteIcon name="bookmark" /><span>{{ item.title }}</span>
    </a>
    <p v-if="!favorites.length" role="status">还没有收藏。在指南或地点页点书签图标，就能从这里快速打开。</p>
  </div>
</template>

<style scoped>
.start-options { display: flex; align-items: center; gap: .2rem; border-bottom: 1px solid var(--ujn-border); }
.start-options .el-button { position: relative; color: var(--ujn-muted); padding-inline: .48rem; min-height: 46px; font-size: .76rem; }
.start-options .el-button[aria-pressed=true] { color: var(--ujn-action); }
.start-options .el-button[aria-pressed=true]::after { position: absolute; content: ""; bottom: 0; height: 2px; inset-inline: .48rem; background: currentColor; border-radius: 3px; }
.start-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .4rem; padding-top: .7rem; }
.start-grid a, .start-saved a { display: flex; align-items: center; gap: .48rem; min-height: 48px; padding: .44rem .55rem; font: 550 .76rem/1.5 var(--ujn-ui-font); color: var(--ujn-ink); }
.start-grid a { background: var(--ujn-page-bg); border-radius: var(--ujn-field); }
.start-saved a { border-bottom: 1px solid var(--ujn-border); overflow-wrap: anywhere; }
.start-grid .ujn-icon, .start-saved .ujn-icon { color: var(--ujn-action); width: 1.05rem; height: 1.05rem; }
.start-grid a:hover, .start-saved a:hover { color: var(--ujn-action); background: var(--ujn-soft); }
.start-saved p { margin: .75rem .5rem; color: var(--ujn-muted); font: .74rem/1.6 var(--ujn-ui-font); }
@media (max-width: 360px) {
  .start-grid a { gap: .35rem; padding-inline: .45rem; font-size: .7rem; }
}
</style>
