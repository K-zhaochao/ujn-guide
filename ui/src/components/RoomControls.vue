<script setup>
import { computed, ref } from 'vue';
import { ElButton } from 'element-plus';
import LocationField from './LocationField.vue';
import { normalize } from '../runtime.js';

const props = defineProps({ source: Object });
const { api, current, query } = props.source;
const number = computed(() => normalize(query.value));
const matches = computed(() => {
  if (!/^[1-6]\d?$/.test(number.value) || !current.value) return [];
  return api.floors[current.value.floor - 1].filter(room => room.id.startsWith(number.value))
    .sort((a, b) => a.id.localeCompare(b.id));
});
function change(value) {
  query.value = value;
  api.search(false, value);
}
function reset() {
  api.choose(current.value.floor);
}
</script>

<template>
  <LocationField :query="query" indoor label="输入十教门牌号" placeholder="输入门牌号，如 302"
                 @change="change" @clear="reset" @submit="api.search(true, query)" />
  <div class="room-floors" role="group" aria-label="十教楼层">
    <ElButton v-for="floor in api.floors.length" :key="floor" text :data-floor="floor"
              :aria-pressed="current?.floor === floor" @click="api.choose(floor)">{{ floor }}楼</ElButton>
  </div>
  <div v-if="matches.length" class="room-suggestions" role="group" aria-label="匹配的门牌">
    <ElButton v-for="room in matches" :key="room.id" text :aria-label="room.label"
              @click="api.choose(current.floor, room.id)">{{ room.id }}</ElButton>
  </div>
</template>

<style>
.room-controls[data-campus-component] .room-floors { border-radius: var(--ujn-edge); padding: .16rem; }
.room-controls[data-campus-component] .room-floors .el-button {
  border: none;
  border-radius: var(--ujn-field);
  padding: 0;
  color: var(--ujn-muted);
  font-size: .71rem;
  font-weight: 570;
  min-height: 44px;
}
.room-controls .room-floors .el-button.is-text[aria-pressed=true] { color: var(--ujn-on-selected); background: var(--ujn-selected); }
.room-suggestions {
  display: flex;
  gap: .28rem;
  overflow: auto;
  min-width: 0;
  width: 100%;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  padding-bottom: .16rem;
}
.room-suggestions .el-button.is-text {
  padding-inline: .62rem;
  min-width: 48px;
  min-height: 44px;
  scroll-snap-align: start;
  color: var(--ujn-action);
  background: var(--ujn-soft);
}
@media (max-width: 600px) {
  .room-controls[data-campus-component] { gap: .45rem; }
  .room-controls[data-campus-component] :is(form,.room-floors) { flex-basis: 100%; }
  .room-controls[data-campus-component] .room-floors .el-button { font-size: .68rem; }
  .room-controls[data-campus-component] + .room-board { margin-top: .55rem; border-radius: var(--ujn-edge); }
}
</style>
