<script setup>
import { computed, ref, shallowRef, onMounted } from 'vue';
import { listen } from '../runtime.js';
import ShortcutIcon from './ShortcutIcon.vue';

const props = defineProps({ page: HTMLElement, api: Object, hasGrid: Boolean, edit: HTMLElement });
const slots = shallowRef(props.api.selection());
const groups = computed(() => [slots.value.slice(0, 5), [...slots.value.slice(5), 'all']]);
const services = Object.fromEntries([...props.api.entries.keys(), 'all'].map(id => [id, props.api.service(id)]));
const editor = shallowRef();
const panel = ref(null);
const pending = ref(false);

function refresh() { slots.value = props.api.selection(); }
listen(window, 'storage', event => {
  if (!event.key || event.key === props.api.choices.name) refresh();
});
listen(document, 'ujn-restored', refresh);

async function open() {
  if (pending.value) return;
  if (panel.value) return panel.value.open();
  pending.value = true;
  props.edit.setAttribute('aria-busy', 'true');
  try {
    editor.value = (await import('./ShortcutEditor.vue')).default;
  } catch {
    // 浏览器缓存的是较早一版首页时，原有的编辑器仍能正常保存选择。
    props.api.editor(props.page);
  } finally {
    pending.value = false;
    props.edit.removeAttribute('aria-busy');
  }
}
listen(props.edit, 'click', open);
listen(props.page, 'quickchange', refresh);
onMounted(() => { props.edit.hidden = false; });
</script>

<template>
  <template v-if="hasGrid">
    <div v-for="(group, index) in groups" :key="index" :class="index ? 'ujn-home-more' : 'ujn-home-shortcuts'">
      <a v-for="id in group" :key="id" :data-quick="id" :href="services[id].url.href"
         :aria-label="services[id].label" :target="services[id].external ? '_blank' : undefined"
         :rel="services[id].external ? 'noopener noreferrer' : undefined">
        <ShortcutIcon :id="id" :item="services[id]" />
      </a>
    </div>
  </template>
  <Teleport :to="page">
    <component :is="editor" v-if="editor" ref="panel" :api="api" :services="services" @changed="refresh" />
  </Teleport>
</template>
