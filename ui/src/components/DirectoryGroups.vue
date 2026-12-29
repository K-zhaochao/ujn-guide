<script setup>
import { nextTick, useId } from 'vue';
import { ElIcon } from 'element-plus';
import { ArrowDown, OfficeBuilding, School } from '@element-plus/icons-vue';

defineProps({ groups: Array, label: String, programs: Boolean });
const expanded = defineModel({ type: String, default: '' });
const prefix = useId();

// 展开下一个单位时，上一个单位收起可能移走很长一段内容。让刚点的行留在手指附近。
async function toggle(url, button) {
  const before = button.getBoundingClientRect().top;
  const opening = expanded.value !== url;
  expanded.value = opening ? url : '';
  await nextTick();
  if (!button.isConnected) return;
  button.focus({ preventScroll: true });
  const top = (document.querySelector('.md-header')?.getBoundingClientRect().bottom || 0) + 6;
  const space = innerHeight - 86 - button.offsetHeight - (opening ? 114 : 0);
  const desired = Math.max(top, Math.min(before, space));
  const shift = button.getBoundingClientRect().top - desired;
  if (Math.abs(shift) > 2) window.scrollBy({ top: shift, behavior: 'instant' });
}
</script>

<template>
  <ul class="directory-groups" :aria-label="label">
    <li v-for="(unit, index) in groups" :key="unit.url" :class="{ 'is-expanded': expanded === unit.url }">
      <button class="finder-primary" type="button" :aria-expanded="expanded === unit.url"
              :aria-controls="prefix + '-' + index" @click="toggle(unit.url, $event.currentTarget)">
        <ElIcon aria-hidden="true">
          <svg v-if="unit.icon" viewBox="0 0 24 24"><path :d="unit.icon" /></svg>
          <School v-else-if="programs" /><OfficeBuilding v-else />
        </ElIcon>
        <strong>{{ unit.name }}</strong>
        <small>{{ expanded === unit.url ? '收起' : unit.items.length + (programs ? ' 份' : ' 条') }}</small>
        <ElIcon><ArrowDown /></ElIcon>
      </button>
      <div v-show="expanded === unit.url" :id="prefix + '-' + index" class="directory-expanded">
        <slot v-if="expanded === unit.url" :unit="unit" />
      </div>
    </li>
  </ul>
</template>

<style>
.md-typeset .ujn-page ul.directory-groups {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .48rem;
  list-style: none; margin: .34rem 0 .68rem; padding: 0;
  color: var(--ujn-ink); font: .74rem/1.5 var(--ujn-ui-font);
}
.md-typeset .ujn-page ul.directory-groups > li {
  list-style: none; margin: 0; padding: 0; min-width: 0;
  background: var(--ujn-surface); border: 1px solid var(--ujn-border); border-radius: var(--ujn-edge);
}
.md-typeset .ujn-page ul.directory-groups > .is-expanded { grid-column: 1 / -1; border-color: var(--ujn-ring); }
.ujn-page .directory-groups .finder-primary {
  display: grid; align-items: center; gap: .46rem; grid-template-columns: auto minmax(0,1fr) auto auto;
  text-align: left; width: 100%; min-height: 56px; padding: .42rem .62rem;
  border-radius: var(--ujn-edge); color: var(--ujn-head); background: var(--ujn-surface);
  scroll-margin-block: 4rem; cursor: pointer;
}
.ujn-page .directory-groups li:not(.is-expanded) > button { height: 100%; }
.ujn-page .directory-groups .finder-primary strong { font-size: .76rem; font-weight: 610; overflow-wrap: anywhere; color: var(--ujn-head); }
.ujn-page .directory-groups .finder-primary small { font-size: .68rem; color: var(--ujn-muted); white-space: nowrap; opacity: 1; }
.ujn-page .directory-groups .finder-primary .el-icon:first-child {
  background: var(--ujn-soft); color: var(--ujn-action); width: 1.65rem; height: 1.65rem;
  border-radius: var(--ujn-field); font-size: .96rem;
}
.ujn-page .directory-groups .finder-primary .el-icon:last-child { color: var(--ujn-muted); font-size: .72rem; }
.ujn-page .directory-groups .is-expanded > button {
  position: sticky; top: var(--md-header-height, 3.5rem); z-index: 1;
  box-shadow: 0 1px var(--ujn-border); border-bottom-left-radius: 0; border-bottom-right-radius: 0;
}
.ujn-page .directory-groups .is-expanded > button .el-icon:last-child { transform: rotate(180deg); }
.ujn-page .directory-groups .is-expanded > button :is(small, .el-icon:last-child),
.ujn-page .directory-groups .finder-primary:hover strong { color: var(--ujn-action); }
.ujn-page .directory-expanded { padding-inline: .62rem; }
.ujn-page .directory-expanded :is(a, button) { scroll-margin-block: 7.5rem 5rem; }
.ujn-page .directory-expanded .unit-original {
  display: flex; align-items: center; justify-content: center; min-height: 44px;
  gap: .28rem; font-size: .68rem; color: var(--ujn-action); border-top: 1px solid var(--ujn-border);
}
:root[data-ujn-theme=endfield] .directory-groups .is-expanded > button .el-icon:first-child {
  background: var(--field-night); color: var(--field-yellow); border-radius: 2px;
}
@media (prefers-reduced-motion: no-preference) {
  .directory-groups .finder-primary .el-icon:last-child { transition: transform .2s ease; }
}
@media (max-width: 76.234375em) {
  .ujn-page .directory-groups .is-expanded > button { top: var(--md-header-height, 2.85rem); }
}
@media (max-width: 760px) {
  .md-typeset .ujn-page ul.directory-groups { grid-template-columns: minmax(0, 1fr); gap: .34rem; }
}
</style>
