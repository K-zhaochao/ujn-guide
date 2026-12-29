<script setup>
import { computed } from 'vue';
const props = defineProps({ time: String, showTime: Boolean });
const minute = computed(() => Number(props.time.slice(3)));
const hour = computed(() => Number(props.time.slice(0, 2)) % 12 + minute.value / 60);
</script>

<template>
  <svg viewBox="0 0 138 138" class="campus-dial" aria-hidden="true">
    <g transform="translate(69 69)" fill="none">
      <path v-for="n in 60" :key="n" :transform="'rotate(' + (n - 1) * 6 + ')'"
            :d="'M0 -65v' + (n % 5 === 1 ? 15 : 9)" stroke="currentColor"
            :opacity="n <= Math.max(1, minute) ? 1 : .24" :stroke-width="n % 5 === 1 ? 3 : 2.4" />
      <circle r="44" stroke="var(--ujn-border)" />
      <path d="M0 6V-26" stroke="var(--ujn-ink)" stroke-linecap="round" stroke-width="3" :transform="'rotate(' + hour * 30 + ')'" />
      <path d="M0 7V-40" stroke="currentColor" stroke-linecap="round" stroke-width="2.3" :transform="'rotate(' + minute * 6 + ')'" />
      <text v-if="showTime" y="27" fill="var(--ujn-head)" stroke="var(--ujn-surface)" stroke-width="3"
            paint-order="stroke" font-size="11" text-anchor="middle" font-family="Arial,sans-serif">{{ time }}</text>
      <circle r="4.2" fill="currentColor" /><circle r="1.6" fill="var(--ujn-surface)" />
    </g>
  </svg>
</template>
