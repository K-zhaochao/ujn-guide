<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch, watchEffect } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search, ArrowLeft, ArrowRight, Picture } from '@element-plus/icons-vue';
import { listMemory } from '../list-memory.js';
import { useSwitchSwipe } from '../swipe.js';
import { listen, normalize } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ page: HTMLElement, deck: HTMLElement, pager: HTMLElement, rows: Array, saved: Object, initial: Object });
const { page, deck, pager, rows, saved, initial } = props;
const previous = listMemory(page, 'pet-gallery', () => ({
  query: query.value, page: current.value, size: size.value, chosen: chosen.value, group: group.value,
}));
const labels = ['全部', '多图相册', '已收藏'];
const { strip, keys } = useSwitchSwipe();
const sizes = [8, 12, 24];
const input = ref(null);
const query = ref(previous?.query || initial.query);
const group = ref(labels.includes(previous?.group) ? previous.group : labels[0]);
const current = ref(Number.isSafeInteger(previous?.page) && previous.page > 0 ? previous.page : initial.page);
const size = ref(sizes.includes(previous?.size) ? previous.size : initial.size);
const chosen = ref(previous?.chosen === true || initial.chosen);
const jump = ref(String(current.value));
const error = ref('');
const bookmarks = () => new Set(saved.collection.read().map(item => item.path));
const paths = shallowRef(bookmarks());
const isSaved = row => paths.value.has(row.item.path);
const matches = computed(() => {
  const words = normalize(query.value).split(/\s+/);
  return rows.filter(row => words.every(key => row.match.includes(key)) &&
    (group.value !== labels[1] || row.photos > 1) && (group.value !== labels[2] || isSaved(row)));
});
const count = computed(() => matches.value.reduce((sum, row) => sum + row.photos, 0));
const pages = computed(() => Math.max(1, Math.ceil(matches.value.length / size.value)));
const visible = computed(() => matches.value.slice((current.value - 1) * size.value, current.value * size.value));
const shortlist = computed(() => {
  const length = Math.min(5, pages.value);
  const from = Math.min(Math.max(current.value - 2, 1), pages.value - length + 1);
  return Array.from({ length }, (_, index) => from + index);
});
watch(pages, value => { current.value = Math.min(value, current.value); }, { immediate: true, flush: 'sync' });
watch([current, pages], () => { jump.value = String(current.value); error.value = ''; }, { immediate: true });
watchEffect(() => {
  const active = new Set(visible.value);
  for (const row of rows) {
    row.card.classList.toggle('is-hidden', !active.has(row));
    if (!active.has(row)) continue;
    const image = row.card.querySelector('img[data-pet-src]');
    if (image && !image.getAttribute('src')) image.src = image.dataset.petSrc;
  }
  pager.hidden = !matches.value.length;
});
listen(document, 'ujn-bookmarks', () => { paths.value = bookmarks(); });
const mobile = window.matchMedia('(max-width: 640px)');
listen(mobile, 'change', () => {
  if (!chosen.value) resize(mobile.matches ? 8 : 12, false);
});
onBeforeUnmount(() => { delete deck.dataset.galleryLive; });
function filter(text, category) {
  query.value = text;
  group.value = category;
  current.value = 1;
  error.value = '';
}
function resize(value, manual) {
  const index = (current.value - 1) * size.value;
  size.value = value;
  chosen.value = manual;
  current.value = Math.floor(index / value) + 1;
}
async function focusFirst() {
  await nextTick();
  const first = visible.value[0]?.card.querySelector('.pet-card__shot');
  if (!first) return input.value.focus();
  first.focus({ preventScroll: true });
  deck.scrollIntoView?.({ block: 'start', behavior: 'instant' });
}
function submit(event) {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  focusFirst();
}
function go(value) {
  const number = Number(String(value).normalize('NFKC').trim());
  if (!Number.isSafeInteger(number) || number < 1 || number > pages.value) {
    error.value = '请输入 1 到 ' + pages.value + ' 的整数页码。';
    return;
  }
  current.value = number;
  error.value = '';
  jump.value = String(number);
  focusFirst();
}
function save(row) {
  const index = visible.value.indexOf(row);
  saved.toggle(row.item);
  if (group.value === labels[2] && !isSaved(row)) nextTick(() => {
    const card = visible.value[Math.min(index, visible.value.length - 1)]?.card;
    if (card) card.querySelector('.pet-save')?.focus();
    else input.value.focus();
  });
}
</script>

<template>
  <ElInput id="pet-filter-input" ref="input" :model-value="query" :prefix-icon="Search" clearable
           aria-label="按名字找猫" aria-describedby="pet-filter-count" placeholder="按名字找猫，如优米、图书馆学长"
           autocomplete="off" maxlength="72" enterkeyhint="search" @update:model-value="filter($event, group)"
           @keydown.enter="submit" />
  <div ref="strip" role="group" aria-label="筛选图鉴" class="pet-modes" @keydown="keys">
    <ElButton v-for="label in labels" :key="label" text :aria-pressed="label === group"
              @click="filter(query, label)">{{ label }}</ElButton>
  </div>
  <div id="pet-filter-count" role="status">
    <span v-if="matches.length">{{ matches.length }} 份档案 · {{ count }} 张照片</span>
    <span v-else>{{ group === '已收藏' && !query ? '还没有收藏档案。' : '没有匹配的猫，换个名字试试。' }}</span>
    <ElButton v-if="!matches.length" text @click="filter('', labels[0])">查看全部</ElButton>
    <label v-else>
      <select :value="size" aria-label="每页显示数量" @change="resize(+$event.target.value, true)">
        <option v-for="value in sizes" :key="value" :value="value">每页 {{ value }} 份</option>
      </select>
    </label>
  </div>
  <Teleport v-for="row in visible" :key="row.item.path" :to="row.card">
    <span v-if="row.photos > 1" class="pet-tag" aria-hidden="true"><Picture />{{ row.photos }}</span>
    <ElButton class="pet-save" text :aria-label="(isSaved(row) ? '取消收藏' : '收藏') + row.name"
              :aria-pressed="isSaved(row)" @click="save(row)"><SiteIcon name="bookmark" /></ElButton>
  </Teleport>
  <Teleport :to="pager">
    <div v-if="pages > 1" class="pet-turn">
      <ElButton :icon="ArrowLeft" text :disabled="current === 1" aria-label="上一页" @click="go(current - 1)" />
      <ElButton v-for="index in shortlist" :key="index" text :aria-current="index === current ? 'page' : undefined"
                :aria-label="'第 ' + index + ' 页'" @click="go(index)">{{ index }}</ElButton>
      <ElButton :icon="ArrowRight" text :disabled="current === pages" aria-label="下一页" @click="go(current + 1)" />
    </div>
    <form v-if="pages > 1" class="pet-jump" @submit.prevent="go(jump)">
      <span>第 {{ current }} / {{ pages }} 页</span>
      <input id="pet-page-input" v-model="jump" aria-label="跳转页码" inputmode="numeric" maxlength="4"
             autocomplete="off" :aria-invalid="!!error" :aria-describedby="error ? 'pet-page-error' : undefined" @input="error = ''">
      <ElButton text native-type="submit">跳转</ElButton>
    </form>
    <p v-if="error" id="pet-page-error" role="alert">{{ error }}</p>
  </Teleport>
</template>

<style>
.ujn-page .pet-filter[data-campus-component] {
  display: grid;
  gap: .4rem;
  grid-template-columns: minmax(0, 1fr);
  padding: 0;
  margin: 0;
  border: none;
  border-radius: 0;
  font: .74rem/1.5 var(--ujn-ui-font);
  background: transparent;
}
.ujn-page .pet-filter .el-input__wrapper { min-height: 48px; background: var(--ujn-surface); }
.pet-filter .el-input__inner::placeholder { font-size: .7rem; }
.pet-modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: .3rem; touch-action: pan-y pinch-zoom; }
.pet-modes .el-button.is-text, #pet-pager .el-button.is-text {
  min-height: 44px;
  margin: 0;
  padding-inline: .32rem;
  border: 1px solid var(--ujn-border);
  color: var(--ujn-ink);
  background: var(--ujn-surface);
  font-size: .7rem;
}
.pet-modes .el-button.is-text[aria-pressed=true], #pet-pager .el-button[aria-current=page] {
  color: var(--ujn-action); background: var(--ujn-soft); border-color: var(--ujn-ring);
}
#pet-filter-count:not(.pet-filter__count) {
  display: flex; justify-content: space-between; align-items: center; gap: .34rem;
  color: var(--ujn-muted); font-variant-numeric: tabular-nums; font-size: .68rem;
}
.ujn-page #pet-filter-count select:not([multiple], [size]), .ujn-page #pet-filter-count .el-button {
  color: var(--ujn-action); font-size: .68rem; background: transparent; padding-inline: .26rem; min-height: 44px;
  border: 0; font-weight: 600;
}
.ujn-page #pet-deck[data-gallery-live] {
  gap: clamp(.48rem, 2vw, .9rem);
  margin-top: .28rem;
  scroll-margin-top: 4rem;
}
.ujn-page #pet-deck[data-gallery-live] .pet-card {
  position: relative;
  background: var(--ujn-surface);
  box-shadow: none;
  border-color: var(--ujn-border);
  border-radius: var(--ujn-edge);
  transform: none;
}
.ujn-page #pet-deck[data-gallery-live] .pet-card__plate {
  justify-content: start;
  padding: .25rem 44px .25rem .62rem;
  background: var(--ujn-surface);
  min-height: 48px;
}
.ujn-page #pet-deck[data-gallery-live] .pet-card__name { color: var(--ujn-head); font-size: .74rem; text-align: start; }
.ujn-page #pet-deck[data-gallery-live] .pet-card__shot { aspect-ratio: 4 / 5; background: var(--ujn-soft); }
.ujn-page #pet-deck[data-gallery-live] .pet-card__shot:focus-visible { outline: 3px solid var(--ujn-action); outline-offset: -4px; }
#pet-deck .pet-save.el-button.is-text {
  position: absolute; right: 2px; bottom: 2px; min-width: 44px; min-height: 44px; padding: 0;
  background: transparent; color: var(--ujn-muted);
}
#pet-deck .pet-save.el-button[aria-pressed=true] { color: var(--ujn-action); }
#pet-deck .pet-save[aria-pressed=true] svg { fill: currentColor; }
#pet-deck .pet-tag {
  position: absolute; right: .4rem; top: .4rem; background: rgb(10 13 14 / 74%); color: white;
  pointer-events: none; display: inline-flex; align-items: center; gap: .16rem; border-radius: min(var(--ujn-field), .28rem);
  font: 600 .62rem/1.5 var(--ujn-ui-font); padding: .12rem .35rem;
}
#pet-deck .pet-tag svg { width: .72rem; fill: currentColor; }
#pet-pager:has(.pet-turn) { display: grid; grid-template-columns: minmax(0, 1fr); margin: .86rem 0; gap: .5rem; }
#pet-pager[hidden] { display: none; }
.pet-turn { width: min(100%, 20rem); display: flex; justify-self: center; justify-content: center; gap: .16rem; }
#pet-pager .pet-turn .el-button { min-width: 0; flex: 1; max-width: 48px; font-variant-numeric: tabular-nums; padding: 0; }
#pet-pager .pet-turn .el-button:disabled { color: var(--ujn-muted); background: transparent; }
.pet-jump {
  display: flex; gap: .42rem; font-size: .7rem; align-items: center; justify-content: center;
  color: var(--ujn-muted); font-variant-numeric: tabular-nums;
}
.pet-jump #pet-page-input {
  min-height: 44px; width: 3.3rem; border: 1px solid var(--ujn-border); background: var(--ujn-surface);
  border-radius: var(--ujn-field); padding: .26rem; font-size: 16px; text-align: center; color: var(--ujn-ink);
}
#pet-pager .pet-jump .el-button.is-text { padding-inline: .6rem; color: var(--ujn-action); }
#pet-pager #pet-page-error { text-align: center; color: var(--ujn-ink); font-size: .7rem; margin: 0; }
@media (min-width: 720px) {
  .ujn-page .pet-filter[data-campus-component] { grid-template-columns: minmax(0, 1fr) minmax(14rem, .66fr); }
  #pet-filter-count { grid-column: 1 / -1; }
  .pet-modes .el-button.is-text { min-height: 48px; }
}
@media (min-width: 641px) and (max-width: 900px) {
  .ujn-page #pet-deck[data-gallery-live] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
