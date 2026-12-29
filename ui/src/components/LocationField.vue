<script setup>
import { ref } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search, Close } from '@element-plus/icons-vue';

const props = defineProps({ query: String, label: String, placeholder: String, indoor: Boolean });
const emit = defineEmits(['change', 'submit', 'clear']);
const field = ref(null);
function clear() {
  emit('clear');
  field.value.focus();
}
function keydown(event) {
  if (event.isComposing || event.keyCode === 229 || !props.query || event.key !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  clear();
}
function submit() {
  emit('submit');
  field.value?.blur();
}
</script>

<template>
  <form class="location-field" role="search" :aria-label="label" @submit.prevent="submit">
    <ElInput ref="field" :model-value="query" :prefix-icon="Search" size="large" autocomplete="off"
             :inputmode="indoor ? 'numeric' : 'search'" :maxlength="indoor ? 24 : 64"
             enterkeyhint="search" :placeholder="placeholder" :aria-label="label"
             @update:model-value="emit('change', $event)" @keydown="keydown" @focus="indoor && $event.target.select()">
      <template #suffix>
        <ElButton v-if="query" text :icon="Close" :aria-label="indoor ? '清空门牌' : '清除地图搜索'"
                  :data-room-reset="indoor ? '' : null" :data-map-clear="indoor ? null : ''" @click="clear" />
      </template>
    </ElInput>
    <ElButton v-if="indoor" type="primary" native-type="submit">查找</ElButton>
  </form>
</template>

<style>
.ujn-page .location-field {
  display: flex;
  align-items: center;
  gap: .45rem;
  margin: 0;
  min-width: 0;
  flex: 1 1 13rem;
}
.location-field .el-input { min-width: 0; }
.location-field .el-input input::placeholder { font-size: .72rem; }
.location-field .el-input .el-input__wrapper { padding-right: .24rem; }
.ujn-page .location-field .el-input .el-button.is-text {
  width: 44px;
  min-height: 44px;
  margin: 0;
  padding: 0;
  color: var(--ujn-muted);
  font-size: .92rem;
}
.ujn-page .location-field .el-button[type=submit] {
  color: var(--ujn-on-selected);
  height: 48px;
  padding-inline: .86rem;
  font-size: .74rem;
  font-weight: 600;
}
@media (max-width: 600px) {
  .location-field .el-input__wrapper { background: var(--ujn-surface); }
}
</style>
