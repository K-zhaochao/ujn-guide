<script setup>
import { ElButton } from 'element-plus';

const props = defineProps({ matches: Array, selected: Array, api: Object, grouped: Boolean });
defineEmits(['toggle']);

// 使用学院页作为相对地址基准，旧离线索引仍能通过专业名访问原件。
function attachments(item) {
  const page = props.api.link(item);
  return (item.fileUrls || []).flatMap((path, index) => {
    const label = item.files[index];
    if (!label) return [];
    if (path === '#original') return [{ label, href: new URL(path, page).href }];
    if (typeof path !== 'string' || !path.startsWith('../../appendix/')) return [];
    const url = new URL(path, page);
    if (!url.href.startsWith(new URL('../../appendix/', page).href)) return [];
    const download = url.pathname.endsWith('.docx');
    if (!download && !url.pathname.endsWith('.pdf')) return [];
    return [{ label, href: url.href, download, target: download ? undefined : '_blank' }];
  });
}
</script>

<template>
  <div v-for="{ item, matchedCourse } in matches" :key="item.url" class="ujn-program-result">
    <div class="program-summary">
      <a :href="api.link(item)">
        <small v-if="!grouped">{{ item.school }}{{ item.code ? ' · ' + item.code : '' }}</small>
        {{ item.name }}
        <small v-if="api.summaryText(item)">{{ api.summaryText(item) }}</small>
        <span v-if="matchedCourse">核心课程含“{{ matchedCourse }}”</span>
      </a>
      <div class="program-attachments">
        <a v-for="file in attachments(item)" :key="file.href" :href="file.href"
           :target="file.target" :download="file.download ? '' : undefined" rel="noopener"
           :aria-label="file.label + ' · ' + item.name">{{ file.label }}</a>
      </div>
    </div>
    <ElButton v-if="!item.collection" text :aria-pressed="selected.includes(item)"
              :aria-label="(selected.includes(item) ? '已选，取消对比' : '对比') + item.name"
              :disabled="selected.length === 2 && !selected.includes(item)" @click="$emit('toggle', item, $event.currentTarget)">
      {{ selected.includes(item) ? '已选' : '对比' }}
    </ElButton>
  </div>
</template>

<style>
.ujn-program-result .program-summary { flex: 1; min-width: 0; }
.ujn-program-result .program-summary > a { display: block; font-size: .76rem; padding: .6rem 0 .14rem; min-height: 44px; }
.program-attachments { display: flex; flex-wrap: wrap; column-gap: .72rem; }
.ujn-program-result .program-attachments a {
  flex: none; display: inline-flex; align-items: center; font-size: .68rem; color: var(--ujn-action);
  padding: .2rem 0; min-height: 44px; max-width: 100%; font-weight: 560;
}
.ujn-program-result .program-attachments a:hover { text-decoration: underline; }
.ujn-program-result .program-attachments a[target]::after { content: '↗' / ''; margin-left: .2rem; }
.ujn-program-result .program-attachments a[download]::after { content: '↓' / ''; margin-left: .2rem; }
</style>
