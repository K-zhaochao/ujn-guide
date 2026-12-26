<script setup>
import { ref, nextTick, onUnmounted } from 'vue';
import { ElIcon } from 'element-plus';
import { ArrowRight } from '@element-plus/icons-vue';
import { destinations } from '../navigation.js';
import { listen, siteURL } from '../runtime.js';

defineProps({ links: { type: Array, required: true } });
const list = ref(null);
const opened = ref(null);
let timer;

function close(restore = false) {
  clearTimeout(timer);
  if (restore && opened.value !== null) {
    list.value.children[opened.value]?.querySelector('.md-tabs__link')?.focus({ preventScroll: true });
  }
  opened.value = null;
}

function hover(event, index) {
  if (event.pointerType !== 'mouse') return;
  clearTimeout(timer);
  timer = setTimeout(() => { opened.value = index; }, 180);
}

async function enter(event, index, name) {
  if (!destinations[name]) return;
  event.preventDefault();
  clearTimeout(timer);
  opened.value = index;
  await nextTick();
  list.value?.querySelector('.campus-flyout a')?.focus({ preventScroll: true });
}

listen(document, 'keydown', event => {
  if (event.key === 'Escape' && opened.value !== null) close(list.value.contains(document.activeElement));
});
listen(document, 'pointerdown', event => {
  if (!list.value.contains(event.target)) close();
});
listen(document, 'scroll', () => close(), { passive: true });
onUnmounted(() => clearTimeout(timer));
</script>

<template>
  <ul ref="list" class="md-tabs__list" @pointerleave="close()" @click="close()"
      @focusout="!list.contains($event.relatedTarget) && close()">
    <li v-for="(link, index) in links" :key="link.href" class="md-tabs__item"
        :class="{ 'md-tabs__item--active': link.active }" @pointerenter="hover($event, index)">
      <a class="md-tabs__link" :href="link.href" :aria-current="link.active ? 'page' : undefined"
         :aria-keyshortcuts="destinations[link.text] ? 'ArrowDown' : undefined"
         :title="destinations[link.text] ? link.text + '，按下方向键展开快捷入口' : undefined"
         @keydown.down="enter($event, index, link.text)" @focus="opened !== index && close()">
        {{ link.text }}
      </a>
      <div v-if="opened === index && destinations[link.text]" class="campus-flyout"
           role="group" :aria-label="link.text + '快捷入口'">
        <a v-for="[label, path] in destinations[link.text]" :key="path" :href="siteURL(path)">
          {{ label }} <ElIcon aria-hidden="true"><ArrowRight /></ElIcon>
        </a>
      </div>
    </li>
  </ul>
</template>

<style>
@media (min-width: 76.25em) {
  .md-header .md-tabs:has(.campus-flyout),
  .md-header .md-tabs:has(.campus-flyout) .md-tabs__list { overflow: visible; contain: none; }
  .md-header [data-campus-component] .md-tabs__item { position: relative; }
  .md-header .md-tabs__item:has(.campus-flyout) .md-tabs__link { color: var(--ujn-action); }
}
.campus-flyout {
  position: absolute;
  top: calc(100% - .28rem);
  left: 50%;
  transform: translateX(-50%);
  display: grid;
  grid-template-columns: repeat(2, minmax(0,1fr));
  width: 16rem;
  z-index: 6;
  gap: .14rem;
  padding: .42rem;
  border: 1px solid var(--ujn-border);
  border-radius: .85rem;
  box-shadow: var(--ujn-menu-shadow);
  background: var(--ujn-surface);
}
.campus-flyout a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding-inline: .55rem;
  color: var(--ujn-ink);
  font: 550 .72rem/1.45 var(--ujn-ui-font);
  border-radius: .5rem;
}
.campus-flyout .el-icon { color: var(--ujn-muted); font-size: .67rem; }
.campus-flyout a:is(:hover,:focus-visible) { background: var(--ujn-soft); color: var(--ujn-action); }
@media (max-width: 76.234375em) { .campus-flyout { display: none; } }
</style>
