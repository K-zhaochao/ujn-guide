<script setup>
import { computed, h, onUnmounted, ref, shallowRef } from 'vue';
import { ElButton } from 'element-plus';

const { api, row } = defineProps({ api: Object, row: Object });
const issue = row.issue;
const url = api.base + '/' + issue.number;
const full = ref(false);
const body = String(issue.body_text || issue.body || '这条留言还没有详细说明。');
const preview = [...body].slice(0, 260).join('');
const expanded = ref(false);
const replies = shallowRef([]);
const error = ref('');
const pending = ref(false);
const more = ref(false);
let next = 1;
let disposed = false;

function Author({ entry }) {
  const author = String(entry.user?.login || '同学');
  const src = entry.user?.avatar_url || '';
  const date = api.relativeTime(entry.created_at);
  return h('div', { class: 'gh-issue__header' }, [
    h('span', { class: 'gh-issue__avatar', 'aria-hidden': true }, [
      author.slice(0, 1).toUpperCase(),
      /^https:\/\/avatars\.githubusercontent\.com\//.test(src)
        ? h('img', { src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer',
          onError: event => { event.target.hidden = true; } }) : null,
    ]),
    h('span', { class: 'gh-issue__meta' }, '@' + author + (date ? ' · ' + date : '')),
  ]);
}
const action = computed(() => expanded.value ? '收起回复' : '查看回复（' + (Number(issue.comments) || 0) + '）');
async function load() {
  if (pending.value) return;
  error.value = '';
  pending.value = true;
  try {
    const result = await api.replies(issue.number, next);
    if (disposed) return;
    replies.value = replies.value.concat(result.items);
    more.value = result.next;
    next++;
  } catch (failure) {
    if (!disposed) error.value = failure.message;
  } finally {
    pending.value = false;
  }
}
function toggle() {
  expanded.value = !expanded.value;
  if (expanded.value && next === 1) load();
}
onUnmounted(() => { disposed = true; });
</script>

<template>
  <li class="gh-issue">
    <Author :entry="issue" />
    <a class="gh-issue__title" :href="url" target="_blank" rel="noopener noreferrer">
      <span class="gh-issue__number">#{{ issue.number }}</span>{{ issue.title || '校园留言' }}
    </a>
    <p class="gh-issue__body">{{ full || body === preview ? body : preview + '…' }}</p>
    <ElButton v-if="body !== preview" text :aria-expanded="full" @click="full = !full">{{ full ? '收起正文' : '展开全文' }}</ElButton>
    <div v-if="row.labels.length" class="gh-issue__labels">
      <span v-for="(label, index) in row.labels" :key="index" class="gh-issue__label">{{ label }}</span>
    </div>
    <div class="thread-actions">
      <ElButton :aria-expanded="expanded" :aria-controls="'gh-replies-' + issue.number" @click="toggle">{{ action }}</ElButton>
      <a :href="url + '#new_comment_field'" target="_blank" rel="noopener noreferrer">去 GitHub 回复 ↗</a>
    </div>
    <div v-show="expanded" :id="'gh-replies-' + issue.number" class="gh-replies">
      <article v-for="(reply, index) in replies" :key="reply.id || index" class="gh-reply">
        <Author :entry="reply" />
        <p class="gh-reply__body">{{ reply.body_text || reply.body }}</p>
      </article>
      <p class="gh-replies__status" role="status">
        {{ pending ? '正在加载回复…' : error || (replies.length ? '' : '还没有回复，一起来聊聊。') }}
      </p>
      <ElButton v-if="error || more" :disabled="pending" @click="load">{{ error ? '重试加载回复' : '加载更多回复' }}</ElButton>
    </div>
  </li>
</template>

<style scoped>
.md-typeset .gh-issues__list .gh-issue { border: 1px solid var(--ujn-border); margin: 0 0 .7rem; padding: .8rem; background: var(--ujn-surface); }
.gh-issue :deep(.gh-issue__avatar) { position: relative; overflow: hidden; font: 600 14px var(--ujn-ui-font); background: var(--ujn-soft); color: var(--ujn-action); }
.gh-issue :deep(.gh-issue__avatar img) { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.gh-issue :deep(.gh-issue__meta), .gh-issue .gh-issue__number { color: var(--ujn-muted); font-size: .68rem; overflow-wrap: anywhere; }
.gh-issue .gh-issue__title { font-size: .87rem; color: var(--ujn-head); line-height: 1.5; }
.gh-issue .gh-issue__title:hover { color: var(--ujn-action); }
.gh-issue .gh-issue__body, .gh-issue .gh-reply__body { font-size: .77rem; max-height: none; margin: .48rem 0; overflow: visible; }
.gh-issue .gh-issue__label { background: var(--ujn-soft); color: var(--ujn-action); border: none; border-radius: .32rem; padding: .12rem .38rem; font-size: .65rem; }
.thread-actions, .thread-actions a { display: flex; align-items: center; flex-wrap: wrap; gap: .2rem; min-height: 44px; }
.thread-actions { justify-content: space-between; font-size: .7rem; padding-top: .45rem; border-top: 1px solid var(--ujn-border); }
.gh-issue .el-button { min-height: 44px; padding-inline: .54rem; }
.gh-replies { padding-left: .57rem; border-left-color: var(--ujn-ring); }
.gh-replies__status { color: var(--ujn-muted); font-size: .7rem; }
.gh-replies__status:empty { display: none; }
</style>
