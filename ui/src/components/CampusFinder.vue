<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchEffect } from 'vue';
import { ElButton, ElIcon, ElInput } from 'element-plus';
import { ArrowDown, ArrowRight, Close, Location, MapLocation, Search } from '@element-plus/icons-vue';
import DirectoryGroups from './DirectoryGroups.vue';
import PhoneRecord from './PhoneRecord.vue';
import { mapArtwork } from '../appearance.js';
import { listMemory, listOffset } from '../list-memory.js';
import { listen } from '../runtime.js';
import { useSwitchSwipe } from '../swipe.js';

const { source, host } = defineProps({ source: Object, host: HTMLElement });
const { batch, isPhone } = source;
const { strip, keys } = useSwitchSwipe();
const prior = listMemory(host.closest('.ujn-page') || host, 'finder-' + source.kind, () => ({
  query: query.value, scope: scope.value, group: group.value, count: limit.value, groupLimit, offset: listOffset(),
}), forReload);
const savedCount = n => Number.isSafeInteger(n) && n >= batch ? n : batch;
const initial = prior || source.linkedFilter(host.dataset.finderFragment);
const query = ref(initial?.query || '');
const scope = ref(source.scopes.some(s => s.value === initial?.scope) ? initial.scope : '');
const group = ref(scope.value && !query.value.trim() && typeof prior?.group === 'string' ? prior.group : '');
const limit = ref(savedCount(prior?.count));
const input = ref(null);
const list = ref(null);
const state = ref('idle');
const rows = shallowRef([]);
const total = ref(0);
const term = computed(() => query.value.trim());
const currentScope = computed(() => source.scopes.find(it => it.value === scope.value));
const overview = computed(() => !isPhone && !scope.value && !term.value);
const title = computed(() => scope.value && currentScope.value?.title);
const label = computed(() => isPhone ? '查找' + title.value + '电话' : '查找' + (title.value || '两个校区') + '的地点');
const browsing = computed(() => !term.value && Boolean(scope.value));
const departments = computed(() => isPhone && browsing.value);
const units = computed(() => {
  const units = new Map();
  if (departments.value) {
    for (const hit of rows.value) {
      if (!units.has(hit.url)) units.set(hit.url, { url: hit.url, name: hit.detail, items: [] });
      units.get(hit.url).items.push(hit);
    }
  }
  return [...units.values()];
});
const places = computed(() => [...new Set(rows.value.map(row => row.detail))]);
const matches = computed(() => {
  if (departments.value) return [];
  if (!group.value) return rows.value;
  return rows.value.filter(row => row.detail === group.value);
});
const shown = computed(() => matches.value.slice(0, limit.value));
const remaining = computed(() => matches.value.length - shown.value.length);
const elsewhere = computed(() => !rows.value.length && total.value > 0);
const status = computed(() => {
  if (state.value === 'idle') return isPhone
    ? '试试「文学院 教学」或校内短号「69000」。'
    : source.overviewLabel;
  if (state.value === 'loading') return '查找中…';
  if (state.value === 'error') return '暂时无法查找，仍可使用下方分类。';
  if (state.value === 'tour') return scope.value === '舜耕校区'
    ? '3D 漫游仅覆盖主校区，舜耕校区可使用下方校区地图。' : '下方可进入主校区 3D 漫游。';
  if (elsewhere.value) return '其他' + (isPhone ? '类别' : '校区') + '有 ' + total.value + ' 条匹配结果。';
  if (!rows.value.length) return isPhone ? '没有找到。试试部门简称或号码后四位。' : '没有找到。试试楼号或设施名称。';
  if (departments.value) return title.value + ' · ' + units.value.length + ' 个分组 · ' + rows.value.length + ' 条记录';
  if (browsing.value && !isPhone) return title.value + ' · ' + matches.value.length + ' 处地点';
  return (title.value ? title.value + ' · ' : '') + '找到 ' + matches.value.length + ' 条' +
    (isPhone ? ' · 点击号码拨号' : ' · 点击查看详情');
});

let version = 0;
let shelf;
let groupLimit = savedCount(prior?.groupLimit);
let pendingFocus = false;
// “全部”直接读已构建的双校区卡片，无须等待检索索引。选校区或搜索时只显示匹配结果。
watchEffect(() => {
  if (source.fallback) source.fallback.hidden = state.value !== 'error';
  if (source.directory) source.directory.hidden = !overview.value && state.value !== 'error';
});
// 与详情页共用昼夜地图。WebKit 对替换 img 的 CSS content 可能仍显示白天底图。
watchEffect(() => {
  for (const image of source.directory?.querySelectorAll('.place-inset img[src]') || []) {
    const current = image.getAttribute('src');
    const artwork = mapArtwork(current.split('?')[0]);
    if (current !== artwork) image.src = artwork;
  }
});
onBeforeUnmount(() => {
  if (source.fallback) source.fallback.hidden = false;
  if (source.directory) source.directory.hidden = false;
});

function clear() {
  query.value = '';
  input.value.focus();
}
function reset() {
  group.value = scope.value = '';
  clear();
}
function selectGroup(value) {
  if (!group.value) groupLimit = limit.value;
  group.value = value;
  limit.value = value ? batch : groupLimit;
}
async function more() {
  const index = limit.value;
  limit.value += batch;
  await nextTick();
  list.value?.children[index]?.querySelector('.finder-primary, .ujn-dial, .finder-original')?.focus();
}

function focusFirst() {
  const target = state.value === 'tour'
    ? scope.value === '舜耕校区' ? source.map : source.tour
    : list.value?.querySelector('.finder-primary, .ujn-dial') ||
      host.querySelector('.finder-retry button, .finder-units .finder-primary, .finder-original') ||
      (overview.value && source.directory?.querySelector('.place-open'));
  if (!target) return;
  target.focus({ preventScroll: true });
  // 小屏的顶栏和底部导航均会覆盖正文，优先将筛选、搜索和首条结果一起留在屏内。
  const rect = target.getBoundingClientRect();
  const top = (document.querySelector('.md-header')?.getBoundingClientRect().bottom || 0) + 14;
  const bottom = innerHeight - 80;
  if (rect.top >= top && rect.bottom <= bottom) return;
  const start = [host, input.value.$el, target.closest('li'), target].find(node =>
    node && rect.bottom - node.getBoundingClientRect().top <= bottom - top);
  if (start) window.scrollBy({ top: start.getBoundingClientRect().top - top, behavior: 'instant' });
  else target.scrollIntoView?.({ block: 'center' });
}
function keydown(event) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    if (query.value) clear();
    else reset();
  } else if (event.key === 'Enter' || event.key === 'ArrowDown') {
    event.preventDefault();
    if (state.value === 'loading') pendingFocus = true;
    else focusFirst();
  }
}

async function search(restore = false) {
  const current = ++version;
  rows.value = [];
  total.value = 0;
  pendingFocus = false;
  if (!restore) {
    limit.value = groupLimit = batch;
    group.value = '';
  }
  const active = term.value || scope.value;
  shelf?.visible(!active);
  source.showCampus(scope.value, title.value);
  if (!active) { state.value = 'idle'; return; }
  if (source.isTour(term.value)) { state.value = 'tour'; return; }
  state.value = 'loading';
  try {
    const { items, total: count } = await source.find(term.value, scope.value);
    if (current !== version || !host.isConnected) return;
    total.value = count;
    rows.value = items;
    if (group.value && !(departments.value ? units.value.some(unit => unit.url === group.value) : matches.value.length)) group.value = '';
    state.value = 'ready';
  } catch {
    if (current !== version || !host.isConnected) return;
    state.value = 'error';
  }
  await nextTick();
  if (current !== version || !host.isConnected) return;
  if (restore && prior && Number.isFinite(prior.offset)) window.scrollTo(0, prior.offset);
  if (pendingFocus && document.activeElement === input.value?.input) focusFirst();
}

// 整页跳转仅暂存站内已有的公开名称或门牌。任意输入和号码只留在即时导航内存。
function forReload(data) {
  const text = term.value;
  if (!text || source.picks.includes(text) || rows.value.some(row => row.title === text || row.detail === text)) {
    if (isPhone && /\d/.test(text.normalize('NFKC'))) return null;
    return { ...data, query: text };
  }
  if (!isPhone && rows.value.length === 1) {
    const room = rows.value[0].url.match(/\/teaching-10\/#room-([1-6]\d\d)$/);
    if (room) return { ...data, query: '十教 ' + room[1] };
  }
  return null;
}
watch([term, scope], () => search());
// 手机菜单的站内链接可直接选中一栏。同页选择只更新当前记录，不把每次筛选塞进历史。
function openScope() {
  const filter = source.linkedFilter();
  if (!filter) return;
  group.value = '';
  query.value = filter.query;
  scope.value = filter.scope;
  host.scrollIntoView?.({ block: 'start' });
}
listen(window, 'ujn-fragment', openScope);
listen(window, 'hashchange', openScope);
watch([scope, term], () => {
  const filter = source.linkedFilter();
  if (!filter || filter.scope === scope.value && (!filter.query || filter.query === term.value)) return;
  const url = new URL(location.href);
  url.hash = currentScope.value?.key || '';
  history.replaceState(history.state, '', url);
});
onMounted(() => {
  shelf = source.connect();
  search(true);
});
</script>

<template>
  <div class="campus-finder" :class="{ 'finder-overview': overview }">
    <div class="finder-controls">
      <div ref="strip" role="group" class="ujn-switch finder-scopes" :aria-label="source.filterLabel" @keydown="keys">
        <ElButton v-for="option in source.scopes" :key="option.value" text :data-scope="option.value"
                  :aria-pressed="scope === option.value" @click="scope = option.value">{{ option.title }}</ElButton>
      </div>
      <ElInput ref="input" v-model="query" type="search" autocomplete="off" enterkeyhint="search"
               :prefix-icon="Search" :aria-label="label" size="large" :placeholder="source.placeholder"
               maxlength="80" @keydown="keydown">
        <template #suffix>
          <ElButton v-if="query" text data-clear :aria-label="source.clearLabel" @click="clear">
            <ElIcon><Close /></ElIcon>
          </ElButton>
        </template>
      </ElInput>
    </div>
    <div v-if="isPhone || !browsing" class="finder-choices" role="group" :aria-label="source.picksLabel">
      <ElButton v-for="pick in source.picks" :key="pick" text :aria-pressed="pick === term"
                @click="query = term === pick ? '' : pick">{{ pick }}</ElButton>
    </div>

    <div v-else-if="places.length" class="finder-types" role="group" aria-label="筛选地图地点类型">
      <ElButton v-for="type in ['', ...places]" :key="type" text :aria-pressed="type === group"
                @click="selectGroup(type)">{{ type || '全部' }}</ElButton>
    </div>
    <div class="finder-info">
      <p role="status" aria-atomic="true">
        {{ status }}<span v-if="overview" class="finder-swipe"> · 轻点或左右滑动切换校区</span>
        <span v-if="browsing && currentScope?.address" class="finder-address">{{ currentScope.address }}</span>
      </p>
      <a v-if="isPhone && (term || scope)" class="finder-urgent" href="#urgent">紧急联系</a>
      <template v-else-if="!isPhone && browsing && source.map">
        <a :href="source.map.href" class="finder-map-all" :aria-label="scope + '地图'">
          <ElIcon><MapLocation /></ElIcon><span><span class="map-prefix">校区</span>地图</span>
        </a>
        <a v-if="scope === '主校区' && source.tour" :href="source.tour.href" target="_blank" rel="noopener noreferrer"
           aria-label="在新标签页打开主校区 3D 漫游">3D 漫游 ↗</a>
      </template>
    </div>
    <div v-if="state === 'error' || state === 'ready' && !rows.length" class="finder-retry">
      <ElButton v-if="state === 'error'" type="primary" plain @click="search()">重新加载</ElButton>
      <ElButton v-else-if="elsewhere" type="primary" plain @click="scope = ''">
        查看全部 {{ total }} 条结果
      </ElButton>
      <ElButton text @click="reset">清除筛选</ElButton>
    </div>
    <DirectoryGroups v-if="departments && units.length" v-model="group" class="finder-units"
                     :groups="units" :label="title + '列表'">
      <template #default="{ unit }">
        <div class="directory-phones">
          <PhoneRecord v-for="(hit, index) in unit.items" :key="index" :hit="hit"
                       :shelf="shelf" :numbers="source.numbers" grouped />
        </div>
        <a class="unit-original" :href="unit.url">查看{{ unit.name }}原表<ElIcon><ArrowRight /></ElIcon></a>
      </template>
    </DirectoryGroups>
    <ul v-else-if="shown.length" ref="list" class="finder-results" :aria-label="isPhone ? '电话查询结果' : '地点查询结果'">
      <template v-if="isPhone">
        <li v-for="(hit, i) in shown" :key="JSON.stringify([hit.rowUrl, hit.title, hit.lines, i])">
          <PhoneRecord :hit="hit" :shelf="shelf" :numbers="source.numbers" />
        </li>
      </template>
      <template v-else>
        <li v-for="hit in shown" :key="hit.map || hit.url" class="finder-place">
          <a class="finder-primary" :href="hit.url">
            <div class="finder-photo">
              <ElIcon><Location /></ElIcon>
              <img v-if="hit.photo" :src="hit.photo" alt="" width="176" height="132" loading="lazy"
                   decoding="async" @error="$event.target.hidden = true">
            </div>
            <div>
              <span v-if="!browsing">{{ hit.campus }}</span>
              <strong>{{ hit.title }}</strong>
              <small v-if="hit.detail && hit.detail !== hit.title && hit.detail !== group">{{ hit.detail }}</small>
            </div>
          </a>
          <a v-if="hit.map" class="ujn-finder__map" :href="hit.map" :aria-label="'地图 · 查看' + hit.campus + hit.title">
            <ElIcon><MapLocation /></ElIcon>地图
          </a>
        </li>
      </template>
    </ul>
    <ElButton v-if="remaining" data-more type="primary" plain @click="more">
      显示更多（剩余 {{ remaining }} 条）<ElIcon><ArrowDown /></ElIcon>
    </ElButton>
  </div>
</template>

<style>
[data-ujn-finder] { container-type: inline-size; scroll-margin-top: 3.6rem; }
.campus-finder .finder-scopes { touch-action: pan-y pinch-zoom; }
.campus-finder .finder-swipe { display: none; }
@media (any-pointer: coarse) {
  .campus-finder .finder-swipe { display: inline; }
}
@media (min-width: 750px), (min-width: 560px) and (max-height: 480px) {
  .campus-finder .finder-controls {
    display: grid; grid-template-columns: auto minmax(0,1fr); align-items: stretch; gap: .68rem;
  }
  [data-ujn-finder] .campus-finder .finder-controls .finder-scopes { margin-bottom: 0; }
  .campus-finder.finder-overview {
    display: grid; grid-template-columns: 1fr auto; align-items: center; column-gap: .5rem;
  }
  .finder-overview .finder-controls { grid-column: 1/-1; }
  .finder-overview .finder-info { margin-top: .43rem; }
  [data-ujn-finder] .finder-overview .finder-info p { margin: 0; }
}
/* 横屏优先保留结果区，短屏的热门地点和手势提示共用一行。 */
@media (min-width: 560px) and (max-height: 480px) {
  .ujn-page .finder-controls { gap: 8px; }
  .ujn-page .finder-controls .finder-scopes .el-button { padding-inline: 9px; }
  .ujn-page .campus-finder.finder-overview { grid-template-columns: minmax(0,1fr) auto; column-gap: 4px; }
  .ujn-page .campus-finder.finder-overview :is(.finder-choices,.finder-info) { column-gap: 4px; margin-top: 0; }
  .ujn-page .finder-overview .finder-choices .el-button { font-size: .68rem; padding-inline: .4rem; }
  @container (max-width: 26rem) {
    .finder-overview .finder-info { max-width: 160px; text-wrap: balance; }
    .campus-finder .el-input input::placeholder { font-size: .66rem; }
  }
}
.ujn-page .finder-scopes .el-button { min-height: 44px; height: auto; padding-block: 0; }
.campus-finder .el-input .el-input__wrapper { padding-right: .35rem; min-height: 52px; border-color: var(--ujn-ring); }
.campus-finder .el-input input::-webkit-search-cancel-button { display: none; }
.campus-finder .el-input button[data-clear] { width: 44px; padding: 0; font-size: .92rem; color: var(--ujn-muted); }
.campus-finder .el-input { scroll-margin-block: 5rem; }
.campus-finder :is(.finder-choices,.finder-types,.finder-info,.finder-retry,.finder-unit-title) {
  display: flex;
  align-items: center;
  gap: .32rem;
}
.campus-finder :is(.finder-choices,.finder-types) { margin-top: .43rem; flex-wrap: wrap; }
.campus-finder :is(.finder-choices,.finder-types) .el-button {
  min-width: 44px;
  padding: .24rem .6rem;
  min-height: 44px;
  height: auto;
  font-size: .7rem;
  font-weight: 550;
  position: relative;
  isolation: isolate;
}
.campus-finder :is(.finder-choices,.finder-types) .el-button::before {
  content: "";
  position: absolute;
  inset: .23rem 0;
  z-index: -1;
  background: var(--ujn-soft);
  border-radius: var(--ujn-field);
}
.campus-finder :is(.finder-choices,.finder-types) .el-button:is(.is-text:hover, .is-text:focus) { background: transparent; }
.campus-finder :is(.finder-choices,.finder-types) .el-button[aria-pressed=true] { color: var(--ujn-on-selected); }
.campus-finder :is(.finder-choices,.finder-types) .el-button[aria-pressed=true]::before { background: var(--ujn-selected); }
.campus-finder :is(.finder-choices,.finder-types) .el-button:hover::before { box-shadow: inset 0 0 0 1px var(--ujn-action); }
.campus-finder .finder-info, .campus-finder .finder-unit-title { justify-content: space-between; }
.campus-finder .finder-info a {
  display: inline-flex; align-items: center; gap: .24rem; min-height: 44px; flex: none; font-size: .68rem; font-weight: 600;
}
.campus-finder .finder-info a.finder-urgent { color: #af3528; }
[data-md-color-scheme=slate] .campus-finder .finder-info a.finder-urgent { color: #ffab9f; }
.campus-finder .finder-map-all .el-icon { font-size: .81rem; }
.campus-finder .finder-retry { margin-block: .4rem; flex-wrap: wrap; }
.campus-finder :is(.finder-primary,.finder-original) { scroll-margin-block: 4.35rem; }
.ujn-page:has(.finder-map-all) .ujn-map-entries { display: none; }
.campus-finder .finder-address { display: block; font-size: .65rem; }
.campus-finder .finder-info p { flex: 1; }
.campus-finder .finder-info a + a { margin-left: .28rem; }
@container (max-width: 17rem) {
  .campus-finder .finder-map-all .map-prefix { display: none; }
}
.md-typeset [data-ujn-finder] .finder-results {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .57rem;
  margin: .35rem 0 .68rem;
}
.md-typeset .ujn-page .campus-finder .finder-results li {
  border: 1px solid var(--ujn-border); border-radius: var(--ujn-edge); background: var(--ujn-surface);
  margin: 0; min-width: 0; padding: .27rem .7rem; gap: .35rem;
}
.campus-finder .finder-results li:only-child { grid-column: 1/-1; }
.campus-finder .finder-results strong { color: var(--ujn-head); font-size: .78rem; line-height: 1.46; overflow-wrap: anywhere; }
.campus-finder .finder-results li:focus-within { border-color: var(--ujn-ring); }
.campus-finder .finder-results .finder-primary { border-radius: var(--ujn-field); }
.campus-finder .finder-unit-title { min-height: 44px; }
.campus-finder .phone-actions { display: flex; align-items: center; flex: none; }
.campus-finder .finder-unit-title small { margin-bottom: .14rem; }
.campus-finder .finder-phone .finder-original {
  display: inline-grid; place-items: center; min-width: 44px; min-height: 44px; font-size: .66rem;
}
.campus-finder .finder-phone .finder-original:hover { text-decoration: underline; }
.campus-finder .directory-phones { display: grid; gap: 0 1.2rem; grid-template-columns: repeat(2,minmax(0,1fr)); }
.campus-finder .directory-phones .finder-phone { border-bottom: 1px solid var(--ujn-border); padding-block: .25rem; }
.campus-finder .directory-phones .finder-phone:last-child { border-bottom: 0; }
.campus-finder .directory-phones strong { overflow-wrap: anywhere; font-size: .75rem; color: var(--ujn-head); }
.campus-finder .ujn-finder__number { font-size: .73rem; }
.campus-finder .ujn-copy-phone { margin-right: -.34rem; padding: .25rem .43rem; min-width: 44px; }
.finder-phone:has([data-pin][aria-pressed=true]) { box-shadow: inset 0 0 0 1px var(--ujn-ring); }
.md-typeset .ujn-page .campus-finder .finder-results .finder-place { padding: .23rem .52rem; }
.campus-finder .finder-place a.finder-primary:first-child {
  grid-template-columns: auto minmax(0,1fr); align-items: center; gap: .68rem;
  min-width: 0; padding: .32rem 0;
}
.campus-finder .finder-place .finder-photo {
  display: grid; position: relative; width: 4.7rem; aspect-ratio: 4/3; place-items: center;
  overflow: hidden; border-radius: var(--ujn-field); background: var(--ujn-soft); color: var(--ujn-action);
}
.finder-photo .el-icon { font-size: 1.2rem; }
.ujn-page .finder-photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; margin: 0; }
.campus-finder .finder-place .ujn-finder__map {
  display: flex; justify-content: center; align-items: center; min-width: 3.1rem;
  gap: .22rem; font-size: .66rem; font-weight: 550;
}
.finder-place .ujn-finder__map .el-icon { font-size: .82rem; }
.md-typeset .campus-finder .finder-place small { font-size: .65rem; line-height: 1.45; margin-top: .1rem; }
.campus-finder .finder-place span { font-weight: 550; }
.campus-finder button[data-more].el-button { min-height: 44px; margin-top: 0; }
.campus-finder [data-more] .el-icon { margin-left: .2rem; }
@container (max-width: 36rem) {
  .campus-finder .directory-phones { grid-template-columns: minmax(0, 1fr); }
  .md-typeset [data-ujn-finder] .finder-results { grid-template-columns: minmax(0, 1fr); gap: .42rem; }
}
@container (max-width: 22rem) {
  .campus-finder :is(.finder-choices,.finder-types) { column-gap: .2rem; }
  .campus-finder :is(.finder-choices,.finder-types) .el-button { font-size: .68rem; padding-inline: .44rem; }
  .campus-finder .finder-place .finder-photo { width: 3.94rem; }
  .campus-finder .finder-place a.finder-primary:first-child { gap: .52rem; }
  .campus-finder .finder-place .ujn-finder__map { flex-direction: column; gap: .08rem; padding: .18rem; min-width: 46px; line-height: 1.3; }
}
@container (max-width: 16.5rem) {
  .campus-finder :is(.finder-choices,.finder-types) { justify-content: space-between; column-gap: .04rem; }
  .campus-finder :is(.finder-choices,.finder-types) .el-button { font-size: .64rem; padding-inline: .27rem; }
  .campus-finder .finder-scopes .el-button { font-size: .64rem; padding-inline: .12rem; }
  .campus-finder .finder-place .finder-photo { width: 3.15rem; }
  .campus-finder .finder-place a.finder-primary:first-child { gap: .38rem; }
  .campus-finder .finder-results strong { font-size: .72rem; }
  .campus-finder .el-input input::placeholder { font-size: .68rem; }
}
@media (max-width: 600px) {
  .campus-finder .el-input .el-input__wrapper { background: var(--ujn-surface); }
}
</style>
