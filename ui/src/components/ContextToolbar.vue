<script setup>
import { computed, shallowRef, ref } from 'vue';
import { ElButton } from 'element-plus';
import { listen } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ links: Array, page: HTMLElement, saved: Object, preferences: Object });
const pageItem = shallowRef();
const active = ref(false);
const showReader = ['reading', 'place', 'curriculum', 'directory', 'transfer'].includes(props.page.dataset.pageKind) &&
  !props.page.querySelector('[data-campus-map], [data-room-plan], [data-ujn-shelves]');
const pane = shallowRef();
const reader = ref(null);
const pending = ref(false);
const failure = ref(false);

function refresh() {
  pageItem.value = props.saved.pageItem();
  active.value = props.saved.collection.read().some(item => item.path === pageItem.value?.path);
}
const hint = computed(() => (active.value ? '取消收藏 ' : '收藏 ') + (pageItem.value?.title || '本页'));
listen(document, 'ujn-bookmarks', refresh);
refresh();

function apply() {
  if (!showReader) return;
  const [settings] = props.preferences.read();
  if (settings && settings.size !== 'normal') props.page.dataset.readSize = settings.size;
  else delete props.page.dataset.readSize;
  props.page.toggleAttribute('data-read-loose', Boolean(settings?.loose));
  props.page.toggleAttribute('data-read-kai', settings?.font === 'kai');
}
apply();
listen(window, 'storage', event => {
  if (!event.key || event.key === props.preferences.name) apply();
});

async function openReader() {
  if (pending.value) return;
  if (reader.value) return reader.value.open();
  pending.value = true;
  failure.value = false;
  try {
    pane.value = (await import('./ReadingPreferences.vue')).default;
  } catch {
    failure.value = true;
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <template v-for="(link, index) of links" :key="index">
    <span v-if="index" aria-hidden="true">/</span>
    <a :href="link.href" :class="link.className">{{ link.text }}</a>
  </template>
  <div class="ujn-page-actions">
    <button v-if="showReader" type="button" class="reader-opener" data-open-reader aria-haspopup="dialog"
            :aria-busy="pending" title="阅读设置" aria-label="阅读设置" @click="openReader">Aa</button>
    <ElButton text data-save-page :aria-pressed="active" :title="hint" :hidden="!pageItem"
              :aria-label="active ? '已收藏 ' + pageItem?.title + '，点击取消收藏' : hint">
      <SiteIcon name="bookmark" /><span>{{ active ? '已收藏' : '收藏' }}</span>
    </ElButton>
    <ElButton text data-share-page aria-label="分享本页" title="分享本页"><SiteIcon name="share" /></ElButton>
  </div>
  <small v-if="failure" role="alert">阅读设置暂时无法打开，请重试。</small>
  <component :is="pane" v-if="pane" ref="reader" :preferences="preferences" @apply="apply" />
</template>

<style>
/* 与静态按钮等高。即时换页时保持阅读位置，避免在 WebKit 首次测量后收缩。 */
.ujn-context, .ujn-context a { min-height: 44px; }
.ujn-context .ujn-page-actions .el-button {
  min-width: 44px;
  min-height: 44px;
  padding-inline: .4rem;
  color: inherit;
  font-size: .66rem;
}
.ujn-context .ujn-page-actions .el-button:hover { color: var(--ujn-action); background: var(--ujn-soft); }
.ujn-context .ujn-page-actions .el-button > span { display: inline-flex; gap: .26rem; }
.ujn-context .ujn-page-actions .reader-opener {
  font: 650 .89rem/1.3 Georgia, serif;
  letter-spacing: -.045em;
  color: var(--ujn-muted);
}
.ujn-page[data-read-size=large] { --read-size: .95rem; }
.ujn-page[data-read-size=larger] { --read-size: 1.07rem; }
.ujn-page[data-read-size] > :is(p, ul, ol, blockquote, .admonition, details:not(.ujn-mobile-toc)),
.ujn-page[data-read-size] .md-typeset__table table:not([class]) { font-size: var(--read-size, revert-layer); }
.ujn-page[data-read-loose] > :is(p, ul, ol, blockquote, .admonition, details:not(.ujn-mobile-toc)) { line-height: 2.16; }
@media (max-width: 480px) {
  .ujn-context .ujn-page-actions .el-button span span { display: none; }
  .ujn-context .ujn-page-actions .el-button { padding-inline: .25rem; }
}
</style>
