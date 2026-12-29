<script setup>
defineProps({ links: { type: Array, required: true } });
</script>

<template>
  <ul class="md-tabs__list">
    <li v-for="link in links" :key="link.href" class="md-tabs__item"
        :class="{ 'md-tabs__item--active': link.active }">
      <a class="md-tabs__link" :href="link.href" :aria-current="link.active ? 'page' : undefined">
        {{ link.text }}
      </a>
    </li>
  </ul>
</template>
