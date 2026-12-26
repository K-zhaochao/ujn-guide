<script setup>
import { shallowRef } from 'vue';
import { listen } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ links: Array, saved: Object });
const count = shallowRef(props.saved.collection.read().length);
listen(document, 'ujn-bookmarks', () => { count.value = props.saved.collection.read().length; });
</script>

<template>
  <a v-for="link in links" :key="link.href" :href="link.href" :aria-current="link.current">
    <svg aria-hidden="true"><use :xlink:href="link.icon" /></svg>{{ link.text }}
  </a>
  <button type="button" data-open-saved aria-haspopup="dialog" aria-controls="ujn-saved"
          :aria-label="count ? '收藏，共 ' + count + ' 条' : '收藏'" :class="{ 'has-saved': count }">
    <SiteIcon name="bookmark" />收藏
  </button>
</template>
