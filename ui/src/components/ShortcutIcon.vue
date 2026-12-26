<script setup>
import { siteURL } from '../runtime.js';
defineProps({ id: String, item: Object });
const sprite = siteURL('assets/images/shortcuts.svg');
</script>

<template>
  <svg width="51" height="51" viewBox="0 0 64 64" aria-hidden="true"><use :xlink:href="sprite + '#' + id" /></svg>
  {{ item.name }}
  <span v-if="item.external" class="quick-external" aria-hidden="true">↗</span>
</template>
