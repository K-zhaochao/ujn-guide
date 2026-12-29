<script setup>
import { computed, ref } from 'vue';
import { theme } from '../appearance.js';
import { siteURL } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';
import MapInset from './MapInset.vue';

defineProps({ source: Object, location: Object });
const scenes = [
  { photo: 'library', name: '图书馆', point: 'main-library' },
  { photo: 'track', name: '南苑操场', point: 'main-south-track' },
  { photo: 'square', name: '图书馆广场', point: 'main-library' },
];
const index = ref(0);
const scene = computed(() => scenes[index.value]);
const photo = computed(() => siteURL('assets/images/campus-edition-' + scene.value.photo));
const failed = ref(false);
function move(step) {
  failed.value = false;
  index.value = (index.value + step + scenes.length) % scenes.length;
}
let start;
function swipe(event) {
  const end = event.changedTouches[0];
  if (!start || event.touches.length) return;
  const dx = end.clientX - start.clientX;
  if (Math.abs(dx) > Math.max(45, Math.abs(end.clientY - start.clientY) * 1.4)) move(dx > 0 ? -1 : 1);
  start = null;
}
</script>

<template>
  <template v-if="theme === 'journal'">
    <a class="edition-image" :href="siteURL('site-guide/map/#' + scene.point)"
       :aria-label="'在地图上查看' + scene.name"
       @touchstart.passive="start = $event.touches.length === 1 ? $event.touches[0] : null"
       @touchend.passive="swipe" @touchcancel="start = null">
      <img v-if="!failed" :key="scene.photo" class="ujn-home-campus"
           sizes="(max-width: 760px) calc(100vw - 34px), 680px"
           :srcset="photo + '-sm.webp 400w, ' + photo + '-md.webp 720w, ' + photo + '.webp 960w'"
           :src="photo + '.webp'" width="960" height="720" decoding="async" :alt="scene.name" @error="failed = true">
      <span v-else>查看{{ scene.name }}地图 <SiteIcon name="chevron" /></span>
    </a>
    <div class="edition-line">
      <a :href="siteURL('site-guide/map/#' + scene.point)" aria-live="polite">
        主校区 · {{ scene.name }} <span aria-hidden="true">↗</span>
      </a>
      <button aria-label="上一张校园实景" type="button" @click="move(-1)"><SiteIcon name="chevron" /></button>
      <span aria-hidden="true">0{{ index + 1 }} / 0{{ scenes.length }}</span>
      <button aria-label="下一张校园实景" type="button" @click="move(1)"><SiteIcon name="chevron" /></button>
    </div>
  </template>
  <MapInset v-else-if="theme === 'sign'" :source="source" :location="location" />
</template>
