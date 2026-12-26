<script setup>
defineProps({ name: { type: String, required: true } });
</script>

<template>
  <svg class="ujn-icon" aria-hidden="true" viewBox="0 0 24 24">
    <use :xlink:href="'#ujn-i-' + name" />
  </svg>
</template>
