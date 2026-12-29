<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import { ElButton, ElIcon } from 'element-plus';
import { ArrowRight, Check, Delete, Download, Refresh, Cellphone } from '@element-plus/icons-vue';
import { listen } from '../runtime.js';

const { host, manager, app, logo, logoWebp, title, manual, format } = defineProps({
  host: HTMLElement, manager: Object, app: Object, logo: String, logoWebp: String,
  title: String, manual: String, format: Function,
});
const state = shallowRef({ phase: 'idle', status: '正在检查离线资料…' });
const info = computed(() => state.value.info);
const badge = computed(() => {
  const { phase, local, available, current } = state.value;
  if (phase === 'unsupported' || phase === 'blocked') return '暂不可用';
  if (phase === 'checking' || phase === 'idle') return '检查中';
  if (phase === 'removing') return '移除中';
  if (phase === 'cancelling') return '取消中';
  if (phase === 'download') return '下载中';
  if (phase === 'saving' || phase === 'activating') return '保存中';
  if (!local) return available ? '尚未下载' : '需要联网';
  return current ? '已是最新' : available ? '可更新' : '已保存';
});

const standalone = window.matchMedia?.('(display-mode: standalone)');
const mode = ref('');
const asking = ref(false);
const note = ref('');
function syncApp() {
  if (standalone?.matches || navigator.standalone) mode.value = 'running';
  else mode.value = app.status();
  if (mode.value !== 'manual') note.value = '';
}
listen(host, 'ujn-install', syncApp);
if (standalone?.addEventListener) listen(standalone, 'change', syncApp);

async function requestInstall() {
  if (asking.value || mode.value !== 'available') return;
  const keyboard = host.querySelector('[data-install-app]') === document.activeElement;
  asking.value = true;
  try {
    const choice = await app.request();
    if (choice === 'accepted') note.value = '已确认安装，请在设备上查看。';
    else if (choice === 'dismissed') note.value = '已取消安装，可以稍后通过浏览器菜单添加。';
  } catch {
    note.value = '浏览器未能打开安装窗口，可按下方步骤添加。';
  } finally {
    asking.value = false;
    syncApp();
    await nextTick();
    if (keyboard && host.isConnected && document.activeElement === document.body) {
      host.querySelector('.pack-manual')?.focus({ preventScroll: true });
    }
  }
}

// 检查完版本才知道面板高度。首次直达下方说明时补一次定位，用户已开始操作则保持原位。
let section = host.closest('.ujn-page')?.querySelector('h2:target');
if (section) {
  const forget = () => { section = null; };
  for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown']) {
    listen(window, type, forget, { once: true, passive: true });
  }
}

function render(value) {
  const active = document.activeElement;
  const keyboard = host.contains(active) && active.matches('.pack-actions button, [data-pack-status]');
  state.value = value;
  if (section && value.phase !== 'idle' && value.phase !== 'checking') {
    nextTick(() => {
      if (section?.isConnected && section.matches(':target')) section.scrollIntoView?.({ behavior: 'instant' });
      section = null;
    });
  }
  if (keyboard) nextTick(() => {
    // 按钮在保存、取消、检查之间切换。只跟随当前控件，不把已离开的焦点拉回来。
    if (!host.isConnected || document.activeElement !== active && document.activeElement !== document.body) return;
    if (active.isConnected && active.matches('button')) return;
    const next = host.querySelector('.pack-actions button') || host.querySelector('[data-pack-status]');
    if (next && next !== document.activeElement) next.focus({ preventScroll: true });
  });
}

let stop;
onMounted(() => {
  syncApp();
  stop = manager.watch(host, render);
});
onUnmounted(() => stop?.());
</script>

<template>
  <div class="pack-panel">
    <div class="offline-intro">
      <picture>
        <source v-if="logoWebp" type="image/webp" :srcset="logoWebp">
        <img class="ujn-app-icon" :src="logo" width="62" height="62" alt="">
      </picture>
      <div>
        <strong>{{ title }}</strong>
        <span class="pack-badge" :class="{ 'is-saved': state.canDelete }">
          <ElIcon v-if="state.canDelete"><Check /></ElIcon>{{ badge }}
        </span>
      </div>
    </div>
    <dl v-if="info" class="pack-size" data-pack-size>
      <div><dt>收录页面</dt><dd>{{ info.pages }} <span>页</span></dd></div>
      <div><dt>下载大小</dt><dd>{{ format(info.download) }}</dd></div>
      <div><dt>解压后约</dt><dd>{{ format(info.size) }}</dd></div>
    </dl>
    <p tabindex="-1" role="status" aria-atomic="true" :aria-live="state.live || 'polite'" data-pack-status>{{ state.status }}</p>
    <progress v-if="state.canCancel || state.phase === 'activating'" data-pack-progress
              :value="state.progress" max="1" :aria-label="state.phase === 'download' ? '下载进度' : '保存进度'"></progress>
    <div v-if="state.canSave || state.canCancel || state.canRetry || state.canDelete" class="pack-actions">
      <ElButton v-if="state.canSave" type="primary" :icon="Download" data-pack-save @click="manager.save">
        {{ state.local ? '更新离线包' : '下载离线包' }}
      </ElButton>
      <ElButton v-if="state.canCancel" plain data-pack-cancel @click="manager.cancel">取消下载</ElButton>
      <ElButton v-if="state.canRetry" :icon="Refresh" plain data-pack-retry @click="manager.refresh">
        {{ state.available ? '检查更新' : '重新检查' }}
      </ElButton>
      <ElButton v-if="state.canDelete" :icon="Delete" text data-pack-remove @click="manager.clear">删除离线包</ElButton>
    </div>
  </div>
  <div class="install-panel">
    <ElIcon class="install-icon"><Cellphone /></ElIcon>
    <div>
      <strong v-if="mode === 'running'">正在使用校园通应用</strong>
      <strong v-else-if="mode === 'installed'">校园通已安装</strong>
      <strong v-else>添加到主屏幕</strong>
      <span v-if="mode === 'running'">{{ state.local ? '已在应用内保存离线包' : '下载离线包后可断网使用' }}</span>
      <span v-else>从设备图标打开校园通</span>
    </div>
    <ElButton v-if="mode === 'available'" data-install-app type="primary" plain :disabled="asking"
              @click="requestInstall">安装校园通</ElButton>
    <a v-else-if="manual" :href="manual" class="pack-manual">查看步骤<ElIcon><ArrowRight /></ElIcon></a>
    <p v-if="note" role="status" class="install-message">{{ note }}</p>
  </div>
</template>
