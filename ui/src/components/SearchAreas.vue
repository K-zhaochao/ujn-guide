<script setup>
import { ref } from 'vue';
import { ElButton } from 'element-plus';
import { listen } from '../runtime.js';

const props = defineProps({ items: Array, filters: HTMLElement });
const selected = ref(props.items.find(item => item.selected)?.area || '');
listen(props.filters, 'ujn-search-area', event => { selected.value = event.detail; });
</script>

<template>
  <ElButton v-for="item in items" :key="item.area" text :data-area="item.area" :data-paths="item.paths"
            :aria-pressed="selected === item.area">{{ item.title }}</ElButton>
</template>

<style>
#ujn-search-filters .el-button { padding: .28rem .14rem; }
#ujn-search-filters .el-button + .el-button { margin-left: 0; }
</style>
