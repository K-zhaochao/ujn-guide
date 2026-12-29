<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import { ElButton, ElIcon } from 'element-plus';
import { Aim, Minus, Plus } from '@element-plus/icons-vue';
import { siteURL } from '../runtime.js';
import { mapArtwork, theme } from '../appearance.js';

const { source } = defineProps({ source: Object });
const viewport = ref();
const size = ref({ width: 0, height: 0 });
const nearby = shallowRef([]);
const failed = ref(false);
const original = ref(false);
function retry() {
  if (original.value || !source.original) failed.value = true;
  else original.value = true;
}
const scale = ref(1);
const targets = source.points;
const center = targets.length
  ? { x: targets.reduce((sum, p) => sum + p.x, 0) / targets.length,
      y: targets.reduce((sum, p) => sum + p.y, 0) / targets.length }
  : { x: .5, y: .5 };
const ratio = source.height / source.width;
const fit = computed(() => Math.min(size.value.width, size.value.height / ratio) || 1);
const width = computed(() => Math.round(fit.value * scale.value));
const height = computed(() => Math.round(width.value * ratio));
const max = computed(() => source.width * 2 / fit.value);

async function zoom(factor) {
  const view = viewport.value;
  if (!view) return;
  // 默认跟随目标；手动拖到其他区域后，以当前视野为中心放大。
  const pinned = targets.length &&
    (width.value <= view.clientWidth ||
      (center.x * width.value >= view.scrollLeft && center.x * width.value <= view.scrollLeft + view.clientWidth)) &&
    (height.value <= view.clientHeight ||
      (center.y * height.value >= view.scrollTop && center.y * height.value <= view.scrollTop + view.clientHeight));
  const position = factor && !pinned ? {
    x: width.value > view.clientWidth ? (view.scrollLeft + view.clientWidth / 2) / width.value : .5,
    y: height.value > view.clientHeight ? (view.scrollTop + view.clientHeight / 2) / height.value : .5,
  } : center;
  const initial = targets.length ? Math.max(1120, size.value.width * 2.25) / fit.value : 1;
  scale.value = Math.min(max.value, Math.max(1, factor ? scale.value * factor : initial));
  await nextTick();
  if (view.isConnected) {
    view.scrollLeft = position.x * width.value - view.clientWidth / 2;
    view.scrollTop = position.y * height.value - view.clientHeight / 2;
  }
}

let observer;
function measure() {
  const view = viewport.value;
  if (!view?.clientWidth || !view.clientHeight) return;
  if (size.value.width === view.clientWidth && size.value.height === view.clientHeight) return;
  size.value = { width: view.clientWidth, height: view.clientHeight };
  zoom();
}
onMounted(async () => {
  measure();
  if (typeof ResizeObserver !== 'undefined' && viewport.value) {
    observer = new ResizeObserver(measure);
    observer.observe(viewport.value);
  }
  try { nearby.value = await source.nearby(); } catch { /* 目的地坐标随页面发布，周边地名可缺省。 */ }
});
onUnmounted(() => observer?.disconnect());

// 排除与目的地及已有地名重叠的标签。学36和学37共享一张地图，两个标记都要保留。
const labels = computed(() => {
  if (original.value) return [];
  const w = width.value, h = height.value;
  const occupied = targets.map((point, i) => {
    const x = point.x * w, y = point.y * h;
    const half = point.name.length * 7 + 14;
    const below = i || (point.y < .4 && w <= 620);
    const labelX = Math.max(half, Math.min(w - half, x));
    return { left: labelX - half, right: labelX + half, top: y - (below ? 9 : 50), bottom: y + (below ? 50 : 9) };
  });
  const visible = [];
  const distance = point => Math.hypot(point.x - center.x, (point.y - center.y) * ratio);
  for (const point of [...nearby.value].sort((a, b) => distance(a) - distance(b))) {
    const text = point.name.replace(/^第(\d+)教学楼$/, '$1教').replace(/^第(\d+)食堂$/, '$1食堂');
    const x = point.x * w, y = point.y * h;
    const half = text.length * 6.5 + 13;
    const l = x - half, r = x + half, t = y - 14, b = y + 14;
    if (l < 0 || r > w || t < 0 || b > h ||
        occupied.some(box => box.left < r && box.right > l && box.top < b && box.bottom > t)) continue;
    occupied.push({ left: l, right: r, top: t, bottom: b });
    visible.push({ ...point, text });
  }
  return visible;
});

let drag;
function start(event) {
  if (event.button !== 0 || event.pointerType !== 'mouse') return;
  const view = viewport.value;
  view.setPointerCapture(event.pointerId);
  drag = { x: event.clientX + view.scrollLeft, y: event.clientY + view.scrollTop };
}
function pan(event) {
  if (!drag || !viewport.value?.hasPointerCapture(event.pointerId)) return;
  viewport.value.scrollLeft = drag.x - event.clientX;
  viewport.value.scrollTop = drag.y - event.clientY;
}
const position = point => ({ left: point.x * 100 + '%', top: point.y * 100 + '%' });
</script>

<template>
  <template v-if="!failed">
    <div ref="viewport" class="place-scroll" tabindex="0" role="region"
         :aria-label="source.alt + '，拖动或用方向键平移'" @pointerdown="start" @pointermove="pan"
         @lostpointercapture="drag = null" @keydown.home.prevent="zoom()">
      <div class="place-sheet" :style="{ width: width + 'px', height: height + 'px' }">
        <img :src="original ? source.original : mapArtwork(source.src)" draggable="false" :alt="source.alt" @error="retry">
        <span v-for="point in labels" :key="point.id" class="place-nearby" aria-hidden="true"
              :style="position(point)">{{ point.text }}</span>
        <span v-for="point in targets" :key="point.id" :data-point="point.id"
              class="place-marker" :class="{ 'near-top': point.y < .4 }"
              :style="{ ...position(point), '--pin-x': point.x * 100 + 'cqw' }">{{ point.name }}</span>
      </div>
    </div>
    <div class="place-tools" role="group" aria-label="地图控制">
      <span>{{ source.alt }}<small v-if="theme === 'endfield'" class="field-scale"><span
        class="ujn-visually-hidden">，当前缩放 </span>{{ Math.round(scale * 100) }}%</small></span>
      <ElButton text circle aria-label="缩小地图" :disabled="scale <= 1" @click="zoom(.7)">
        <ElIcon><Minus /></ElIcon>
      </ElButton>
      <ElButton text circle aria-label="地图复位" @click="zoom()">
        <ElIcon><Aim /></ElIcon>
      </ElButton>
      <ElButton text circle aria-label="放大地图" :disabled="scale >= max" @click="zoom(1 / .7)">
        <ElIcon><Plus /></ElIcon>
      </ElButton>
    </div>
  </template>
  <div v-else class="place-failed" role="status">
    {{ source.alt }}暂时无法加载
    <a :href="siteURL('site-guide/map/#' + (targets[0]?.id || source.campus))">查看校区原图和地点列表</a>
  </div>
</template>
