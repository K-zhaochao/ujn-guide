<script setup>
defineProps({ text: { type: String, required: true } });
</script>

<template>
  <!-- 只有更新的数字滚入，时间单位与原句保留在同一行，不产生两份倒计时文本。 -->
  <template v-for="(part, index) in text.split(/(\d+)/)" :key="index">
    <span v-if="index % 2" class="field-number"><span :key="part">{{ part }}</span></span>
    <template v-else>{{ part }}</template>
  </template>
</template>
