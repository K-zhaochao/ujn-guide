<script setup>
import { computed } from 'vue';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ source: Object, item: Object, date: Number });
const { api, state, live } = props.source;
const detail = computed(() => [
  state.value.view === 'list' ? api.description(props.item) : '', props.item.place, props.item.teacher,
].filter(Boolean).join(' · '));
const current = computed(() => props.date === state.value.today ? live.value.get(props.item) : null);
</script>

<template>
  <button type="button" class="plan-row" :data-kind="item.kind" :title="'编辑' + item.title" aria-haspopup="dialog"
          :data-phase="current ? current.active ? 'active' : 'next' : undefined" @click="api.edit(item, date)">
    <span class="plan-time"><strong>{{ item.start }}</strong><small>{{ item.end }}</small></span>
    <span class="plan-description">
      <strong>{{ item.title }}</strong>
      <small v-if="detail">{{ detail }}</small>
      <small v-if="state.conflicts.has(item.id)" class="plan-conflict">时间重叠</small>
      <small v-if="current" class="plan-due">
        {{ current.active ? '进行中 · 还剩 ' + current.left : '下一项 · ' + current.left + '后开始' }}
      </small>
    </span>
    <span class="plan-kind">{{ api.kinds[item.kind] }}</span>
    <SiteIcon name="chevron" />
  </button>
</template>
