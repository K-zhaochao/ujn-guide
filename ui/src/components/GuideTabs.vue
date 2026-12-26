<script setup>
import { ref, watchEffect } from 'vue';
import { ElButton } from 'element-plus';

const props = defineProps({ items: Array, group: HTMLElement });
const current = ref(0);
watchEffect(() => {
  props.items.forEach(({ panel }, index) => { panel.hidden = index !== current.value; });
  props.group.hidden = false;
});

function step(event, index) {
  const count = props.items.length;
  current.value = (index + count) % count;
  event.currentTarget.parentElement.children[current.value].focus();
}
</script>

<template>
  <ElButton v-for="({ title, panel }, index) in items" :key="panel.id" text
            :aria-pressed="current === index" :aria-controls="panel.id" @click="current = index"
            @keydown.left.prevent="step($event, index - 1)" @keydown.right.prevent="step($event, index + 1)">
    {{ title }}
  </ElButton>
</template>

<style>
.ujn-page .ujn-services-nav .el-button { font-weight: 500; padding-block: 0; }
.ujn-page .ujn-services-nav button[aria-pressed=true] { font-weight: 650; }
.ujn-page .ujn-services-nav .el-button:not(:disabled) { background: transparent; }
</style>
