<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { ElButton } from 'element-plus';
import { FullScreen, Close } from '@element-plus/icons-vue';
import LocationField from './LocationField.vue';
import { useSwitchSwipe } from '../swipe.js';

const props = defineProps({ source: Object });
const { strip, keys } = useSwitchSwipe();
const { api, state, active } = props.source;
const get = selector => api.root.querySelector(selector);
const groups = get('.map-groups');
const list = get('.map-results');
const current = get('.map-current');
const interactive = get('[data-map-interactive]');
const sibling = interactive.nextSibling;
let scrollY;
const canExpand = typeof HTMLDialogElement === 'function' && typeof HTMLDialogElement.prototype.showModal === 'function';
const modal = ref(null);
const expanded = ref(false);
const failed = ref('');
const other = computed(() => api.campuses.find(item => item.id !== state.value.campus));

function show() {
  if (!canExpand || modal.value?.open) return;
  // 移动的是同一份交互图层。保留选中位置、缩放、输入和事件，无需另取一张地图。
  scrollY = window.scrollY;
  expanded.value = true;
  modal.value.append(interactive);
  modal.value.showModal();
  nextTick(() => {
    get('[data-map-exit]')?.focus({ preventScroll: true });
    api.center();
  });
}
function restore(focus = true) {
  if (!expanded.value) return;
  expanded.value = false;
  api.root.insertBefore(interactive, sibling);
  if (focus) nextTick(() => {
    if (!api.root.isConnected) return;
    api.center();
    window.scrollTo(0, scrollY);
    get('[data-map-expand]')?.focus({ preventScroll: true });
  });
}
onBeforeUnmount(() => {
  modal.value?.close();
  restore(false);
});
function selectPoint(point) {
  api.select(point, { fromList: !expanded.value });
}
</script>

<template>
  <div ref="strip" class="ujn-switch" role="group" aria-label="选择校区" @keydown="keys">
    <ElButton v-for="item in api.campuses" :id="item.id" :key="item.id" :data-campus="item.id"
              :aria-pressed="state.campus === item.id" text @click="state.campus !== item.id && api.changeCampus(item.id)">
      {{ item.label }}
    </ElButton>
  </div>
  <LocationField :query="state.term" label="搜索地图地点"
                 :placeholder="state.campus === 'main' ? '搜十教、学12、校医院…' : '搜文史楼、学8、六食堂…'"
                 @change="api.search" @submit="api.submit" @clear="api.search('')" />
  <ElButton v-if="state.other && other" class="map-alternate" text type="primary" @click="api.changeCampus(other.id)">
    {{ other.label }}有 {{ state.other }} 处匹配，切换查看
  </ElButton>
  <Teleport :to="groups">
    <button v-for="name in api.groups" :key="name" type="button"
            :aria-pressed="!state.term.trim() && name === state.group" @click="api.changeGroup(name)">{{ name }}</button>
  </Teleport>
  <Teleport :to="list">
    <button v-for="point in state.hits" :key="point.id" type="button" :data-location="point.id"
            :aria-pressed="point.id === active?.id" @click="selectPoint(point)">{{ point.name }}</button>
  </Teleport>
  <Teleport :to="current">
    <img v-if="active?.photo && active.photo !== failed" :key="active.photo" class="map-thumb"
         :src="active.photo" width="62" height="44" alt="" decoding="async" @error="failed = $event.target.src">
  </Teleport>
  <Teleport v-if="canExpand" :to="api.frame">
    <button v-if="!expanded" class="map-enlarge" type="button" aria-haspopup="dialog" aria-controls="map-enlarged"
            data-map-expand title="全屏查看地图" aria-label="全屏查看地图" @click="show"><FullScreen aria-hidden="true" /></button>
    <button v-else class="map-enlarge" type="button" data-map-exit title="退出全屏" aria-label="退出全屏"
            @click="modal.close()"><Close aria-hidden="true" /></button>
  </Teleport>
  <Teleport v-if="canExpand" :to="api.root">
    <dialog ref="modal" id="map-enlarged" aria-label="全屏校园示意图" @close="restore()" @keydown.stop />
  </Teleport>
</template>

<style>
.ujn-map .map-toolbar[data-campus-component] .ujn-switch { padding: .18rem; touch-action: pan-y pinch-zoom; }
.ujn-map .map-toolbar .ujn-switch .el-button { min-height: 44px; padding-block: 0; font-size: .72rem; color: var(--ujn-muted); }
.ujn-map .map-toolbar .ujn-switch .el-button[aria-pressed=true] { background: var(--ujn-soft); color: var(--ujn-action); }
.map-toolbar .map-alternate.el-button { min-height: 44px; color: var(--ujn-action); font-size: .7rem; }
.map-current .map-thumb {
  order: -1;
  width: 3.1rem;
  height: 2.2rem;
  flex: none;
  margin-right: .14rem;
  border-radius: var(--ujn-radius-sm);
  object-fit: cover;
}
.map-current:has(.map-thumb) > svg { display: none; }
.ujn-page .ujn-map .map-enlarge {
  position: absolute;
  top: .52rem;
  right: .52rem;
  z-index: 1;
  display: grid;
  place-items: center;
  min-height: 44px;
  min-width: 44px;
  border-radius: var(--ujn-field);
  background: var(--ujn-surface);
  color: var(--ujn-head);
  box-shadow: 0 2px 9px #17284224;
}
.map-enlarge svg { width: 1rem; height: 1rem; }
.ujn-map #map-enlarged {
  width: 100%;
  height: 100dvh;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: calc(.55rem + env(safe-area-inset-top)) calc(.58rem + env(safe-area-inset-right))
           calc(.4rem + env(safe-area-inset-bottom)) calc(.58rem + env(safe-area-inset-left));
  border: none;
  color: var(--ujn-ink);
  background: var(--ujn-page-bg);
  overflow-y: auto;
  overscroll-behavior: contain;
}
body:has(#map-enlarged[open]) { overflow: hidden; }
#map-enlarged [data-map-interactive] { display: flex; flex-direction: column; height: 100%; }
#map-enlarged [data-map-interactive] > * { flex: none; }
#map-enlarged [data-map-interactive] > .map-frame { flex: 1; min-height: 10rem; margin-top: .5rem; }
#map-enlarged .map-frame .map-viewport { height: 100%; }
#map-enlarged .map-results { max-height: min(5rem, 15dvh); overflow-y: auto; }
#map-enlarged .map-results:empty { display: none; }
#map-enlarged .map-results button { min-height: 44px; }
#map-enlarged .map-current { padding-block: .35rem; }
@media (min-width: 981px) {
  #map-enlarged [data-map-interactive] { display: grid; grid-template-columns: minmax(0, 1fr) 21rem; grid-template-rows: auto auto auto auto 1fr; gap: .7rem .9rem; }
  #map-enlarged [data-map-interactive] > .map-frame { grid-area: 1 / 1 / -1 / 2; margin-top: 0; }
  #map-enlarged [data-map-interactive] > :not(.map-frame) { grid-column: 2; }
  #map-enlarged [data-map-interactive] > .map-results { grid-row: 5; max-height: none; align-content: start; }
  #map-enlarged .map-toolbar > * { flex-basis: 100%; }
  #map-enlarged .map-toolbar .ujn-switch .el-button, #map-enlarged .map-groups button { flex: 1; padding-inline: .1rem; }
}
@media (max-width: 600px) {
  .ujn-map .map-toolbar .location-field { flex-basis: 100%; }
  .ujn-page .ujn-map .map-frame { border-radius: var(--ujn-edge); }
  .ujn-map .map-current:has(.map-thumb) { padding-block: .38rem; }
  .ujn-map .map-current:has(.map-thumb) > a { gap: .1rem; }
  .ujn-map .map-count { line-height: 1.5; }
}
@media (max-height: 550px) and (max-width: 980px) {
  #map-enlarged [data-map-interactive] > :is(.map-results,.map-groups) { display: none; }
  #map-enlarged .map-toolbar { flex-wrap: nowrap; }
  #map-enlarged .map-toolbar .ujn-switch { width: auto; }
}
</style>
