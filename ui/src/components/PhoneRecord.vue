<script setup>
const props = defineProps({ hit: Object, shelf: Object, numbers: Function, grouped: Boolean });
// 复用原通讯录的短号换算、异常号码提示、复制降级与置顶规则。
const vNumbers = { mounted: node => props.numbers(node) };
const vPin = {
  mounted(node) {
    const button = props.shelf?.pinButton(props.hit);
    if (button) node.append(button);
  },
};
</script>

<template>
  <div class="finder-phone">
    <div class="finder-unit-title">
      <div>
        <small v-if="!grouped">{{ hit.detail }}</small>
        <strong>{{ hit.title }}</strong>
      </div>
      <span class="phone-actions">
        <a class="finder-original" :href="hit.rowUrl || hit.url"
           :aria-label="hit.rowUrl === hit.url ? '查看分组 ' + hit.detail : '查看' + hit.title + '的原表记录'">原表</a>
        <span v-pin></span>
      </span>
    </div>
    <small v-if="hit.title.includes('、') && hit.lines.length > 1">原表合列了多个部门和号码，请先确认对应业务。</small>
    <div v-numbers>
      <div v-for="(line, index) in hit.lines" :key="index" class="ujn-finder__number">{{ line }}</div>
    </div>
  </div>
</template>
