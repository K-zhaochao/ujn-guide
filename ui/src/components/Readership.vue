<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { ElButton, ElIcon } from 'element-plus';
import { ArrowRight, Check, View } from '@element-plus/icons-vue';
import { listen, siteURL } from '../runtime.js';
import { TOTAL_VIEWS, TTL, nextMidnight } from '../../../workers/readership/policy.mjs';
import { readingEnabled } from '../reading-preference.js';
import { articleInfo, available, fresh, ranking, record, snapshot, voted, writeSignal } from '../readership.js';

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
const hasTotal = computed(() => Number.isSafeInteger(stats.value?.total) && stats.value.total >= TOTAL_VIEWS &&
  /^\d{4}-\d\d-\d\d$/.test(stats.value.since));
let controller, timer, expiry;
let counted = false;

function pause() {
  clearTimeout(timer);
  clearTimeout(expiry);
  controller?.abort();
}

function stop() {
  pause();
  ready.value = false;
  stats.value = null;
  sending.value = '';
}

function active() {
  return available() && page.isConnected && document.visibilityState === 'visible';
}

async function refresh() {
  if (!active()) return;
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  if (!fresh(stats.value, Date.now())) stats.value = null;
  const data = await snapshot(signal);
  if (!active() || signal.aborted) return;
  stats.value = data;
  ready.value = Boolean(data);
  // 仅在前台按快照生成时间刷新。跨北京时间午夜换日，失败则等下一周期。
  const now = Date.now();
  // 本机时钟可能快于边缘节点。若拿到的摘要已经超过缓存期，等下一周期再取。
  const remaining = data ? data.generatedAt + TTL - now : 0;
  const delay = remaining > 0 && remaining < TTL ? remaining : TTL;
  expiry = setTimeout(refresh, Math.min(delay, nextMidnight(now) - now) + 50);
}

function load() {
  pause();
  if (!available()) return stop();
  if (!active()) return;
  if (count && voted(id) && !answers.value) answers.value = 'previous';
  // 独立计时，避免慢汇总阻塞上报。后台或切页取消未达标的计时，
  // 已达标的事件则允许完成，只有主动退出统计才中止写入。
  if (!counted) {
    timer = setTimeout(async () => {
      if (active() && !counted) counted = await record(id, 'view', writeSignal());
    }, 1500);
  }
  refresh();
}

async function vote(action) {
  if (answers.value || sending.value || !active()) return;
  failed.value = false;
  sending.value = action;
  const signal = writeSignal();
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
        <span>近 7 天</span>
      </div>
      <nav class="reading-ranks" :aria-label="places ? '热门地点排行' : '热门指南排行'">
        <a v-for="(row, index) in rows" :key="row.href" :href="row.href">
          <span class="reading-rank" :aria-label="'第' + (index + 1) + '名'">0{{ index + 1 }}</span>
          <span class="reading-title">{{ row.title }}</span>
          <span class="reading-hits">{{ format(row.views) }} 次</span>
          <ElIcon><ArrowRight /></ElIcon>
        </a>
      </nav>
    </section>
  </Teleport>
  <Teleport v-if="total && hasTotal" :to="total">
    <span class="reading-sum" title="统计首页、地点通入口与公开指南的浏览次数">累计浏览 <b>{{ format(stats.total) }}</b> 次</span>
    <span class="reading-since">自 {{ stats.since.replaceAll('-', '.') }} 起统计</span>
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
