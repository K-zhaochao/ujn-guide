<script setup>
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import { ElButton, ElIcon, ElInput } from 'element-plus';
import { ArrowDown, ArrowLeft, ArrowRight, Close, Location, MapLocation, OfficeBuilding, Search } from '@element-plus/icons-vue';
import { listMemory } from '../list-memory.js';

const { source, host } = defineProps({ source: Object, host: HTMLElement });
const { batch, isPhone } = source;
const prior = listMemory(host, 'finder-' + source.kind, () => ({
  query: query.value, scope: scope.value, group: group.value, count: limit.value, groupLimit, offset: window.scrollY,
}), forReload);
const savedCount = n => Number.isSafeInteger(n) && n >= batch ? n : batch;
const query = ref(prior?.query || '');
const scope = ref(source.scopes.some(s => s.value === prior?.scope) ? prior.scope : '');
const group = ref(scope.value && !query.value.trim() && typeof prior?.group === 'string' ? prior.group : '');
const limit = ref(savedCount(prior?.count));
const input = ref(null);
const list = ref(null);
const state = ref('idle');
const rows = shallowRef([]);
const total = ref(0);
const term = computed(() => query.value.trim());
const title = computed(() => scope.value && source.scopes.find(it => it.value === scope.value)?.title);
const label = computed(() => isPhone ? '查找' + title.value + '电话' : '查找' + (title.value || '两个校区') + '的地点');
const browsing = computed(() => !term.value && Boolean(scope.value));
const departments = computed(() => isPhone && browsing.value && !group.value);
const units = computed(() => {
  const units = new Map();
  if (isPhone && browsing.value) {
    for (const hit of rows.value) {
      if (!units.has(hit.url)) units.set(hit.url, { url: hit.url, name: hit.detail, size: 0 });
      units.get(hit.url).size++;
    }
  }
  return [...units.values()];
});
const places = computed(() => [...new Set(rows.value.map(row => row.detail))]);
const matches = computed(() => {
  if (departments.value) return units.value;
  if (!group.value) return rows.value;
  return rows.value.filter(row => (isPhone ? row.url : row.detail) === group.value);
});
const shown = computed(() => matches.value.slice(0, limit.value));
const remaining = computed(() => matches.value.length - shown.value.length);
const elsewhere = computed(() => !rows.value.length && total.value > 0);
const status = computed(() => {
  if (state.value === 'idle') return isPhone
    ? '试试「文学院 教学」或校内短号「69000」。'
    : '两个校区一起查，也可以搜「舜耕 食堂」。';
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
let pendingFocus = false;
let groupLimit = savedCount(prior?.groupLimit);
// 号码识别、短号换算、复制降级和置顶均使用原通讯录实现，不拼接 HTML。
const vNumbers = { mounted: node => source.numbers(node) };
const vPin = {
  mounted(node, { value }) {
    const button = shelf?.pinButton(value);
    if (button) node.append(button);
  },
};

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
async function openUnit(unit) {
  selectGroup(unit.url);
  await nextTick();
  host.querySelector('.finder-back')?.focus();
}
async function back() {
  const index = units.value.findIndex(unit => unit.url === group.value);
  selectGroup('');
  await nextTick();
  list.value?.children[index]?.querySelector('button')?.focus();
}
async function more() {
  const index = limit.value;
  limit.value += batch;
  await nextTick();
  list.value?.children[index]?.querySelector('.finder-primary, .ujn-dial, .ujn-finder__group')?.focus();
}

function focusFirst() {
  const target = state.value === 'tour'
    ? scope.value === '舜耕校区' ? source.map : source.tour
    : list.value?.querySelector('.finder-primary, .ujn-dial') ||
      host.querySelector('.finder-retry button, .ujn-finder__group');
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
    if (group.value && !matches.value.length) group.value = '';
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
onMounted(() => {
  shelf = source.connect();
  search(true);
});
</script>

<template>
  <div class="campus-finder">
    <div role="group" class="ujn-switch finder-scopes" :aria-label="source.filterLabel">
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
    <div v-if="isPhone || !browsing" class="finder-choices" role="group" :aria-label="source.picksLabel">
      <ElButton v-for="pick in source.picks" :key="pick" text :aria-pressed="pick === term"
                @click="query = term === pick ? '' : pick">{{ pick }}</ElButton>
    </div>

    <div v-else-if="places.length" class="finder-types" role="group" aria-label="筛选地图地点类型">
      <ElButton v-for="type in ['', ...places]" :key="type" text :aria-pressed="type === group"
                @click="selectGroup(type)">{{ type || '全部' }}</ElButton>
    </div>
    <div class="finder-info">
      <p role="status" aria-atomic="true">{{ status }}</p>
      <a v-if="isPhone && (term || scope)" class="finder-urgent" href="#urgent">紧急联系</a>
      <a v-else-if="!isPhone && browsing && source.map" :href="source.map.href" class="finder-map-all">
        <ElIcon><MapLocation /></ElIcon>校区地图
      </a>
    </div>
    <div v-if="state === 'error' || state === 'ready' && !rows.length" class="finder-retry">
      <ElButton v-if="state === 'error'" type="primary" plain @click="search()">重新加载</ElButton>
      <ElButton v-else-if="elsewhere" type="primary" plain @click="scope = ''">
        查看全部 {{ total }} 条结果
      </ElButton>
      <ElButton text @click="reset">清除筛选</ElButton>
    </div>
    <template v-if="isPhone && group">
      <ElButton text type="primary" class="finder-back" @click="back">
        <ElIcon><ArrowLeft /></ElIcon>返回{{ title }}列表
      </ElButton>
    </template>

    <ul v-if="shown.length" ref="list" class="finder-results" :class="{ 'finder-units': departments }"
        :aria-label="departments ? title + '列表' : isPhone ? '电话查询结果' : '地点查询结果'">
      <template v-if="departments">
        <li v-for="unit in shown" :key="unit.url">
          <button class="finder-primary" type="button" @click="openUnit(unit)">
            <ElIcon><OfficeBuilding /></ElIcon>
            <strong>{{ unit.name }}</strong><small>{{ unit.size }} 条</small>
            <ElIcon><ArrowRight /></ElIcon>
          </button>
        </li>
      </template>
      <template v-else-if="isPhone">
        <li v-for="(hit, i) in shown" :key="JSON.stringify([hit.rowUrl, hit.title, hit.lines, i])" class="finder-phone">
          <div class="finder-unit-title">
            <a class="ujn-finder__group" :href="hit.url" :aria-label="'查看分组 ' + hit.detail">{{ hit.detail }}</a>
            <span v-pin="hit"></span>
          </div>
          <a v-if="hit.rowUrl !== hit.url" class="finder-original" :href="hit.rowUrl"
             :aria-label="'查看' + hit.title + '的原表记录'">
            <strong>{{ hit.title }}</strong><ElIcon><ArrowRight /></ElIcon>
          </a>
          <strong v-else>{{ hit.title }}</strong>
          <small v-if="hit.title.includes('、') && hit.lines.length > 1">原表合列了多个部门和号码，请先确认对应业务。</small>
          <div v-numbers>
            <div v-for="(line, index) in hit.lines" :key="index" class="ujn-finder__number">{{ line }}</div>
          </div>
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
              <span>{{ hit.campus }}</span>
              <strong>{{ hit.title }}</strong>
              <small v-if="hit.detail && hit.detail !== hit.title">{{ hit.detail }}</small>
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
.campus-finder { container-type: inline-size; }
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
.campus-finder :is(.finder-back,.finder-primary,.finder-original) { scroll-margin-block: 4.35rem; }
.campus-finder .finder-back.el-button { padding-inline: .24rem; gap: .32rem; font-size: .69rem; }
.campus-finder .finder-back .el-icon { margin-right: .2rem; }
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
.campus-finder .finder-unit-title > span { flex: none; }
.campus-finder .finder-phone .ujn-finder__group { min-height: 44px; }
.campus-finder .finder-phone .finder-original {
  display: inline-flex; gap: .26rem; align-items: center; min-height: 36px; padding-block: .14rem;
}
.finder-original .el-icon { flex: none; font-size: .64rem; color: var(--ujn-muted); }
.finder-phone .finder-original:hover strong, .finder-units .finder-primary:hover strong { color: var(--ujn-action); }
.campus-finder .ujn-finder__number { font-size: .73rem; }
.campus-finder .ujn-copy-phone { margin-right: -.34rem; padding: .25rem .43rem; min-width: 44px; }
.finder-phone:has([data-pin][aria-pressed=true]) { box-shadow: inset 0 0 0 1px var(--ujn-ring); }
.campus-finder .finder-units .finder-primary {
  display: grid; grid-template-columns: auto 1fr auto auto; gap: .45rem; width: 100%; height: 100%;
  align-items: center; padding: .22rem 0; text-align: left; min-height: 52px;
}
.finder-units .finder-primary .el-icon:first-child {
  background: var(--ujn-soft); width: 1.72rem; height: 1.72rem; border-radius: var(--ujn-field); font-size: .95rem;
}
.finder-units .finder-primary .el-icon:last-child { color: var(--ujn-muted); font-size: .65rem; }
.finder-units small { white-space: nowrap; }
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
