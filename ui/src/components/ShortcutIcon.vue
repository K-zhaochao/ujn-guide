<script setup>
import { siteURL } from '../runtime.js';
defineProps({ id: String, item: Object });
const sprite = siteURL('assets/images/services.svg');
</script>

<template>
  <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><use :xlink:href="sprite + '#' + id" /></svg>
  {{ item.name }}
  <span v-if="item.external" class="quick-external" aria-hidden="true">↗</span>
</template>
