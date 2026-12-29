<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { ElButton, ElIcon } from 'element-plus';
import { ArrowRight, Check, View } from '@element-plus/icons-vue';
import { listen, siteURL } from '../runtime.js';
import { readingEnabled } from '../reading-preference.js';
import { articleInfo, available, clearHistory, fresh, ranking, record, snapshot, voted } from '../readership.js';

const { page, id } = defineProps({ page: HTMLElement, id: String });
const top = page.querySelector('[data-reading-top]');
const count = page.querySelector('[data-reading-count]');
const total = page.querySelector('[data-reading-total]');
const places = id === 'places';
const stats = shallowRef(null);
const ready = ref(false);
const answers = ref('');
const sending = ref('');
const failed = ref(false);
const rows = computed(() => top ? ranking(stats.value?.[id], places) : []);
const info = computed(() => articleInfo(stats.value, id));
const format = n => n.toLocaleString('zh-CN');
const hasTotal = computed(() => Number.isSafeInteger(stats.value?.total) && stats.value.total >= 30 &&
  /^\d{4}-\d\d-\d\d$/.test(stats.value.since));
let controller, timer, expiry;
let counted = false;

function stop() {
  clearTimeout(timer);
  clearTimeout(expiry);
  controller?.abort();
  sending.value = '';
  ready.value = false;
  stats.value = null;
}

function active() {
  return available() && page.isConnected && document.visibilityState !== 'hidden';
}

async function load() {
  clearTimeout(timer);
  if (!available()) return stop();
  if (!active()) return;
  const start = Date.now();
  if (!controller || controller.signal.aborted) controller = new AbortController();
  const { signal } = controller;
  if (count && voted(id) && !answers.value) answers.value = 'previous';
  const data = await snapshot(signal);
  if (!active() || signal.aborted) return;
  stats.value = data;
  ready.value = Boolean(data);
  if (!data) return;
  // 离开当前页、切到后台或只快速掠过时不计入。停留时间从可见时开始计算。
  if (!counted) {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (active() && !counted) counted = await record(id, 'view', signal);
    }, Math.max(0, 1500 - (Date.now() - start)));
  }
  // 长时间停留不轮询。快照过期后收起数字，回到前台时按需刷新。
  clearTimeout(expiry);
  const midnight = Math.floor((start + 8 * 3600000) / 86400000 + 1) * 86400000 - 8 * 3600000;
  expiry = setTimeout(() => {
    if (!fresh(data, Date.now())) stats.value = null;
  }, Math.min(midnight, data.generatedAt + 600000) - Date.now() + 50);
}

async function vote(action) {
  if (answers.value || sending.value || !active()) return;
  failed.value = false;
  sending.value = action;
  const { signal } = controller;
  const ok = await record(id, action, signal);
  if (signal.aborted) return;
  sending.value = '';
  if (ok) answers.value = action;
  else failed.value = true;
}

watch(rows, list => { if (top) top.hidden = !list.length; });
watch(readingEnabled, enabled => {
  if (enabled) load();
  else {
    stop();
    clearHistory();
    failed.value = false;
  }
});
listen(document, 'visibilitychange', load);
listen(window, 'online', load);
listen(window, 'offline', stop);
listen(window, 'pagehide', stop);
listen(window, 'pageshow', event => { if (event.persisted) load(); });
onMounted(load);
onUnmounted(stop);
</script>

<template>
  <Teleport v-if="top && rows.length" :to="top">
    <section class="reading-top" :aria-label="places ? '热门地点' : '大家在看'">
      <div class="ujn-home-heading">
        <h2>{{ places ? '热门地点' : '大家在看' }}</h2>
        <span>近 7 天浏览量</span>
      </div>
      <nav class="reading-ranks" :aria-label="places ? '热门地点排行' : '热门指南排行'">
        <a v-for="(row, index) in rows" :key="row.href" :href="row.href">
          <span class="reading-rank" :aria-label="'第' + (index + 1) + '名'">0{{ index + 1 }}</span>
          <span>{{ row.title }}</span>
          <span class="reading-hits"><ElIcon><View /></ElIcon>{{ format(row.views) }} 次</span>
          <ElIcon><ArrowRight /></ElIcon>
        </a>
      </nav>
    </section>
  </Teleport>
  <Teleport v-if="total && hasTotal" :to="total">
    <span title="统计首页、地点通入口与公开指南的浏览次数">自 {{ stats.since.replaceAll('-', '.') }} 起累计浏览 <b>{{ format(stats.total) }}</b> 次</span>
  </Teleport>
  <Teleport v-if="count && info.views" :to="count">
    <span title="含今天在内的七个自然日，同一浏览器半小时内重复打开只计一次">
      <ElIcon><View /></ElIcon>近 7 天浏览 <b>{{ format(info.views) }}</b> 次
    </span>
  </Teleport>
  <section v-if="count && ready" class="reading-vote campus-ui" aria-label="指南反馈">
    <div>
      <strong role="status">{{ answers ? (answers === 'previous' ? '已提交反馈' : '感谢你的反馈') : '这篇指南对你有帮助吗？' }}</strong>
      <small v-if="info.votes">{{ format(info.votes) }} 条反馈中，{{ info.percent }}% 认为有帮助</small>
      <small v-if="failed" role="alert">反馈未送达，请稍后再试。</small>
    </div>
    <div v-if="!answers" class="reading-options">
      <ElButton :loading="sending === 'helpful'" :disabled="!!sending" @click="vote('helpful')">
        <ElIcon v-if="sending !== 'helpful'"><Check /></ElIcon>有帮助
      </ElButton>
      <ElButton :loading="sending === 'unclear'" :disabled="!!sending" @click="vote('unclear')">没解决</ElButton>
    </div>
    <a v-else :href="siteURL('contribute/')">补充或纠错 <ElIcon><ArrowRight /></ElIcon></a>
  </section>
</template>
