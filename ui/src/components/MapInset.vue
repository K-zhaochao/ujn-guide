<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { siteURL } from '../runtime.js';
import { mapArtwork } from '../appearance.js';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ source: Object, location: Object });
const frame = ref();
const size = shallowRef({ width: 390, height: 210 });
const points = shallowRef(new Map());
const target = computed(() => props.location.value?.url.split('#')[1]);
const override = ref('');
watch(target, () => { override.value = ''; });
const center = computed(() => points.value.get(override.value || target.value) || points.value.get('main-t10'));
const main = computed(() => !center.value?.id.startsWith('shungeng-'));
const map = computed(() => {
  const { width, height } = size.value;
  const w = Math.max(1110, width * 2.9);
  const h = w * (main.value ? 1234 / 2400 : 788 / 1600);
  return {
    width: w, height: h,
    left: Math.min(0, Math.max(width - w, width * .5 - center.value.x * w)),
    top: Math.min(0, Math.max(height - h, height * .56 - center.value.y * h)),
  };
});

// 与完整地图使用同一份坐标。先排目标楼，再放能完整点击、不与控件重叠的邻近地点。
const pins = computed(() => {
  if (!center.value) return [];
  const { width, height } = size.value;
  const { width: w, height: h, left, top } = map.value;
  const nearby = main.value
    ? ['main-library', 'main-t11', 'main-t10', 'main-se', 'main-c8', 'main-d12', 'main-hospital', 'main-t1']
    : ['shungeng-library', 'shungeng-arts', 'shungeng-c6', 'shungeng-c7', 'shungeng-gym'];
  const taken = [{ l: 0, r: 116, t: 0, b: 57 }, { l: width - 62, r: width, t: height - 60, b: height },
    { l: 0, r: 84, t: height - 23, b: height }];
  const out = [];
  for (const id of new Set([center.value.id, ...nearby, ...points.value.keys()])) {
    const point = points.value.get(id);
    if (point?.campus !== center.value.campus) continue;
    const active = id === center.value.id;
    const label = active ? point.name : point.name.replace(/^第(\d+)教学楼$/, '$1 教').replace('第', '');
    const half = Math.min(width / 2 - 4, Math.max(23, label.length * (active ? 7.5 : 6.4) + 11));
    const x = point.x * w + left, y = point.y * h + top;
    const l = x - half, r = x + half, t = y - (active ? 38 : 22), b = y + (active ? 42 : 22);
    if (l < 2 || r > width - 2 || t < 0 || b > height) continue;
    if (taken.some(rect => l < rect.r + 1 && r > rect.l - 1 && t < rect.b && b > rect.t)) continue;
    taken.push({ l, r, t, b });
    out.push({ label, id, x, y, active, name: point.name });
  }
  return out;
});
let observer;
const unavailable = ref(false);
onMounted(async () => {
  const measure = () => { size.value = { width: frame.value.clientWidth, height: frame.value.clientHeight }; };
  measure();
  if ('ResizeObserver' in window) {
    observer = new ResizeObserver(measure);
    observer.observe(frame.value);
  }
  try {
    const data = await props.source.points();
    points.value = new Map(data.map(point => [point.id, point]));
  } catch {
    unavailable.value = true;
  }
});
onUnmounted(() => observer?.disconnect());
const mapURL = id => siteURL('site-guide/map/' + (id ? '#' + id : ''));
</script>

<template>
  <div ref="frame" class="map-inset" role="group" aria-label="校园示意图">
    <template v-if="center && !unavailable">
      <img alt="" draggable="false" :src="mapArtwork(siteURL('assets/images/map-' + (main ? 'main' : 'shungeng') + '.svg'))"
           :style="{ left: map.left + 'px', top: map.top + 'px', width: map.width + 'px', height: map.height + 'px' }"
           @error="unavailable = true">
      <a v-for="pin in pins" :key="pin.id" :href="mapURL(pin.id)" :aria-label="'查看' + pin.label + (pin.label === pin.name ? '' : '，' + pin.name)"
         class="inset-label" :class="{ target: pin.active }" :style="{ left: pin.x + 'px', top: pin.y + 'px' }">
        <svg v-if="pin.active" width="34" height="40" viewBox="0 0 34 40" aria-hidden="true">
          <ellipse cx="17" cy="36" rx="9" ry="2.5" fill="#141f3040"/>
          <path d="M17 37S2 26 2 16a15 15 0 1 1 30 0C32 26 17 37 17 37Z" stroke="#ffda3c" stroke-width="1.5" fill="#151719"/>
          <circle cx="17" cy="16" r="5.7" fill="#ffda3c"/>
        </svg>
        <span>{{ pin.label }}</span>
      </a>
      <button class="inset-switch" type="button" :aria-label="'当前' + center.campus + '，切换校区'"
              @click="override = main ? 'shungeng-library' : 'main-t10'">
        <SiteIcon name="place" />{{ center.campus }} ⇄
      </button>
      <small>校园示意图</small>
      <a class="inset-open" :href="mapURL(center.id)" aria-label="展开校园地图">
        <svg width="21" height="21" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6M4 4l6 6m4 4 6 6m-16 0 6-6m4-4 6-6" />
        </svg>
      </a>
    </template>
    <a v-else class="inset-fallback" :href="mapURL(center?.id || target)">
      打开{{ center?.campus || '校园' }}地图 <SiteIcon name="chevron" />
    </a>
  </div>
</template>
