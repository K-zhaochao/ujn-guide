<script setup>
import { onMounted, ref, watch } from 'vue';
import { connectField } from '../endfield.js';
import { ElButton, ElIcon } from 'element-plus';
import { Setting, Files, Download, Check, Close, ArrowRight } from '@element-plus/icons-vue';
import { appearanceFields, defaults, modes, themes } from '../../../docs/javascripts/appearance.js';
import { appearance, applyColors, colorMode, theme } from '../appearance.js';
import { listen, siteURL } from '../runtime.js';
import { blocked, endpoint, readKey, readingEnabled, setReading, syncReading } from '../reading-preference.js';

const { store } = defineProps({ store: Object });
const dialog = ref(null);
const trigger = ref(null);
const warning = ref('');
const system = window.matchMedia?.('(prefers-color-scheme: dark)');
const links = [
  { title: '离线使用', path: 'tools/offline/', icon: Download, detail: '下载校园指南、地图与搜索索引' },
  { title: '备份与恢复', path: 'tools/backup/', icon: Files, detail: '迁移课表、收藏与个性设置' },
];

function sync() {
  const [saved] = store.read();
  // 先前手动选过深色或浅色的读者沿用旧设置。
  const mode = document.documentElement.dataset.ujnPreviousMode || defaults.mode;
  appearance.value = saved ? appearanceFields(saved) : { ...defaults, mode };
  applyColors(system?.matches);
}

function set(change) {
  appearance.value = { ...appearance.value, ...change };
  applyColors(system?.matches);
  const saved = store.write([appearanceFields(appearance.value)]);
  document.querySelector('[data-ujn-backup]')?.dispatchEvent(new Event('recordschange'));
  warning.value = saved ? '' : '浏览器无法保存，设置仅在本标签页生效。';
}
function chooseMode(mode) {
  set(theme.value === 'clock' ? { clockMode: mode } : { mode });
}
function toggleReading() {
  warning.value = setReading(!readingEnabled.value) ? '' : '浏览器无法保存，设置仅在本标签页生效。';
}
function close() {
  if (dialog.value?.open) dialog.value.close();
}
function open() {
  if (!dialog.value.open) dialog.value.showModal();
}
onMounted(() => {
  sync();
  watch(theme, (value, _, cleanup) => {
    if (value === 'endfield' && window.matchMedia) cleanup(connectField());
  }, { immediate: true });
});
if (system?.addEventListener) listen(system, 'change', () => applyColors(system.matches));
listen(window, 'storage', event => {
  if (!event.key || event.key === store.name) sync();
  if (endpoint && (!event.key || event.key === readKey)) syncReading();
});
listen(window, 'pageshow', sync);
listen(document, 'ujn-restored', sync);
listen(document, 'ujn-open-settings', open);
listen(window, 'popstate', close);
</script>

<template>
  <button ref="trigger" type="button" class="ujn-icon-button" data-open-settings title="主题与设置"
          aria-label="主题与设置" aria-haspopup="dialog" aria-controls="ujn-settings" @click="open">
    <ElIcon><Setting /></ElIcon>
  </button>
  <Teleport to="body">
    <dialog ref="dialog" id="ujn-settings" class="ujn-dialog campus-settings campus-ui"
            aria-labelledby="ujn-settings-title" @click.self="close" @keydown.stop>
      <div>
        <header role="presentation">
          <h2 id="ujn-settings-title">主题与设置</h2>
          <button type="button" class="ujn-icon-button" aria-label="关闭设置" autofocus @click="close">
            <ElIcon><Close /></ElIcon>
          </button>
        </header>
        <div class="settings-body">
          <h3>界面主题</h3>
          <div class="theme-grid" role="group" aria-label="选择界面主题">
            <button type="button" v-for="t in themes" :key="t.id" :data-theme-pick="t.id"
                    :aria-pressed="theme === t.id" @click="set({ theme: t.id })">
              <span class="theme-sample" aria-hidden="true">
                <svg viewBox="0 0 170 59" fill="none">
                  <g v-if="t.id === 'endfield'" class="sample-field">
                    <rect width="170" height="59" fill="var(--sample-sky)"/>
                    <path d="M13 13h5m2 0h3m2 0h19" stroke="#fffa00" stroke-width="2"/>
                    <path d="M12 23h47m-47 9h31" stroke="var(--sample-ink)" stroke-width="4"/>
                    <rect x="12" y="41" width="33" height="9" fill="#fffa00" rx="1"/>
                    <path d="m65 22 67-13 30 9-1 4-31-7-63 12Z" fill="#d5d5d5"/>
                    <path d="m68 49 64-6 28 4v-4l-28-5-64 8Zm3-19 59-11 30 7" stroke="#a2a2a2"/>
                    <path d="M73 27v18m7-19v18m8-20v20m7-21v20m19-23v21m7-23v22m7-23v23m8-22v22m5-21v22" stroke="var(--sample-glass)" stroke-width="3"/>
                    <path d="M152 50c-1-15-12-18-1-29-2 12 8 13 3 29" fill="#fffa00"/>
                  </g>
                  <g v-else-if="t.id === 'agenda'">
                    <rect width="170" height="59" fill="#f0f5ff"/>
                    <rect width="142" height="43" x="14" y="8" rx="6" fill="#185ad0"/>
                    <path d="M26 21h28m-28 8h50m-50 9h34" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
                    <path d="M86 46h68M90 44h61l-4-3H94ZM99 40V25h43v15m-48-16-2-4 56-5-2 5ZM103 26v13m4-14v14m4-15v15m18-16v16m4-16v16m4-16v16m-22 0V28h10v11" stroke="#c6e3ff"/>
                  </g>
                  <g v-else-if="t.id === 'journal'">
                    <rect width="170" height="59" fill="#f4f1e6"/>
                    <path d="M13 11h144M13 18h67M13 49h144" stroke="#263c33"/>
                    <path d="M13 27h43m-43 7h54m-54 6h46" stroke="#944228" stroke-width="2"/>
                    <rect x="89" y="17" width="68" height="26" fill="#d7e4df"/>
                    <path d="M89 33q8-9 22-2l23-4q11-13 23-6v22H89Z" fill="#7e9986"/>
                    <path d="M101 40V26h38v14ZM98 23h44v3H98" fill="#29453d"/>
                    <path d="M106 29v9m4-9v9m4-9v9m4-9v9m4-9v9m4-9v9m4-9v9m4-9v9" stroke="#fff"/>
                    <path d="M148 41l-4-17 5 2-3-6 7-4" stroke="#b8312e" stroke-width="2.5"/>
                  </g>
                  <g v-else-if="t.id === 'sign'">
                    <rect width="170" height="59" fill="#e1ebdf"/>
                    <path d="M-4 34h61l21-11h92m-126-6v28m84-46v51" stroke="#fff" stroke-width="6"/>
                    <path d="M0 10h170" stroke="#ffda3c" stroke-width="20"/>
                    <path d="M0 52h170" stroke="#171a1b" stroke-width="14"/>
                    <path d="M104 41s-9-8-9-14a9 9 0 1 1 18 0c0 6-9 14-9 14" fill="#171a1b"/>
                    <circle cx="104" cy="27" r="3.8" fill="#ffda3c"/>
                    <path d="M15 52h23m96 0h20l-4-4m4 4-4 4" stroke="#ffda3c" stroke-width="1.8"/>
                    <rect x="13" y="6" width="144" height="8" rx="1" fill="#fff" stroke="#202322"/>
                  </g>
                  <g v-else>
                    <rect width="170" height="59" fill="#15191a"/>
                    <text x="16" y="41" font-family="Arial,sans-serif" font-size="32" fill="#f2f4ef">25</text>
                    <path d="M60 38h13M20 11h37" stroke="#bef277" stroke-width="3"/>
                    <circle cx="128" cy="30" r="19" stroke="#baf36e" stroke-width="5" stroke-dasharray="1.7 2.57"/>
                    <path d="M117 23l14 9" stroke="#baf36e" stroke-width="1.75"/>
                    <circle cx="128" cy="30" r="2.5" fill="#baf36e"/>
                  </g>
                </svg>
              </span>
              <span class="theme-name">{{ t.name }}<span v-if="t.id === defaults.theme">默认</span>
                <ElIcon v-if="theme === t.id"><Check /></ElIcon>
              </span>
              <small>{{ t.note }}</small>
            </button>
          </div>
          <div class="mode-switch">
            <h3>明暗</h3>
            <div role="group" aria-label="明暗模式">
              <ElButton v-for="(label, id) in modes" :key="id" text :aria-pressed="colorMode === id"
                        :data-color-pick="id" @click="chooseMode(id)">{{ label }}</ElButton>
            </div>
          </div>
          <p v-if="warning" role="status">{{ warning }}</p>
          <a class="settings-link" v-for="link in links" :key="link.path" :href="siteURL(link.path)" @click.exact="close">
            <ElIcon><component :is="link.icon" /></ElIcon>
            <span><strong>{{ link.title }}</strong><small>{{ link.detail }}</small></span>
            <ElIcon><ArrowRight /></ElIcon>
          </a>
          <div v-if="endpoint" class="settings-link reading-choice">
            <span><strong id="reading-setting">参与阅读统计</strong>
              <small id="reading-description">{{ blocked() ? '已按浏览器隐私信号停用' : '只统计公开页面浏览次数和帮助反馈' }}</small>
            </span>
            <button type="button" role="switch" aria-labelledby="reading-setting" aria-describedby="reading-description"
                    :aria-checked="readingEnabled" :disabled="blocked()" @click="toggleReading">
              {{ readingEnabled ? '已开启' : '已关闭' }}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>

<style>
body:has([data-open-settings]) .ujn-footer-links .ujn-setting-fallback,
[data-settings-host]:empty, .md-header [data-settings-host][data-v-app] + .md-header__option { display: none; }
[data-settings-host] { display: flex; }
.ujn-icon-button[data-open-settings] svg, .campus-settings .el-icon svg { fill: currentColor; stroke: none; width: 1em; height: 1em; }
[data-open-settings] .el-icon, .campus-settings .el-icon { font-size: 22px; }
.campus-settings[open] { width: min(94%, 458px); max-height: min(92dvh, 750px); border-radius: var(--ujn-radius-lg); }
.campus-settings header { padding: 7px 12px 7px 21px; background: var(--ujn-surface); position: sticky; top: 0; z-index: 2; }
.campus-settings header h2 { font: 700 19px/1.45 var(--ujn-title-font); color: var(--ujn-head); }
.settings-body { padding: 14px 21px 8px; }
.campus-settings h3 { margin: 0; font: 650 15px/1.5 var(--ujn-ui-font); color: var(--ujn-head); }
.campus-settings .theme-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 11px; margin-top: 11px; }
.campus-settings .theme-grid button {
  padding: 5px 5px 10px; border: 1px solid var(--ujn-border); overflow: hidden; text-align: left;
  border-radius: var(--ujn-field); background: var(--ujn-surface); min-width: 0; cursor: pointer;
}
.campus-settings button[aria-pressed=true] { color: var(--ujn-action); }
.campus-settings .theme-grid button[aria-pressed=true] {
  box-shadow: 0 0 0 1px var(--ujn-action); border-color: var(--ujn-action); background: var(--ujn-soft);
}
.campus-settings .theme-name { color: var(--ujn-head); font: 650 15px/1.4 var(--ujn-ui-font); display: flex; align-items: center; justify-content: space-between; margin: 8px 6px 2px; }
.campus-settings .theme-name i { font-size: 18px; color: var(--ujn-action); }
.campus-settings .theme-grid [data-theme-pick=endfield] {
  display: grid; grid-column: 1 / -1; grid-template-columns: 48% minmax(0, 1fr);
  padding: 5px; align-items: center; column-gap: 9px;
}
.campus-settings [data-theme-pick=endfield] .theme-sample { grid-row: 1 / 3; }
.campus-settings [data-theme-pick=endfield] .theme-name { justify-content: start; gap: 6px; margin-block: 0; }
.campus-settings [data-theme-pick=endfield] .theme-name i { margin-left: auto; }
.campus-settings [data-theme-pick=endfield] .theme-name span {
  background: #262626; color: #fffa00; border-radius: 2px; padding: 1px 5px; font: 600 11px/1.5 var(--ujn-ui-font);
}
.campus-settings small { display: block; color: var(--ujn-muted); font-size: 12.5px; line-height: 1.55; }
.campus-settings .theme-grid small { margin-inline: 6px; }
.theme-sample svg { display: block; width: 100%; border-radius: 6px; }
.sample-field { --sample-sky: #e6f6ff; --sample-ink: #172534; --sample-glass: #5986ab; }
body[data-md-color-scheme=slate] .sample-field { --sample-sky: #232426; --sample-ink: #f4f4f4; --sample-glass: #ddd; }
.campus-settings .mode-switch { display: flex; align-items: center; justify-content: space-between; gap: 5px; margin: 17px 0; }
.campus-settings .mode-switch [role=group] { display: flex; gap: 2px; padding: 3px; background: var(--ujn-panel); border-radius: 9px; }
.campus-settings .mode-switch .el-button { font-size: 14px; font-weight: 500; height: 40px; padding-inline: 14px; margin: 0; border-radius: var(--ujn-radius-sm); color: var(--ujn-muted); }
.campus-settings .mode-switch .el-button[aria-pressed=true] { background: var(--ujn-surface); color: var(--ujn-action); box-shadow: 0 1px 3px #14223819; font-weight: 650; }
.campus-settings .settings-link { display: flex; align-items: center; padding: 11px 0; border-top: 1px solid var(--ujn-border); gap: 14px; min-height: 65px; }
.campus-settings .settings-link > span { flex: 1; }
.campus-settings .settings-link strong { font: 600 15px/1.6 var(--ujn-ui-font); color: var(--ujn-head); }
.campus-settings .reading-choice button {
  height: 44px; min-width: 74px; font: 600 14px var(--ujn-ui-font); color: var(--ujn-ink);
  border: 1px solid var(--ujn-border); border-radius: var(--ujn-radius-sm); cursor: pointer;
}
.campus-settings .reading-choice [aria-checked=true] { background: var(--ujn-selected); color: var(--ujn-on-selected); border-color: transparent; }
.campus-settings .reading-choice button:disabled { cursor: default; }
.campus-settings .settings-link > i { color: var(--ujn-action); }
.campus-settings .settings-link > i:last-child { font-size: 16px; color: var(--ujn-muted); }
.campus-settings p { margin: -5px 0 10px; color: var(--ujn-muted); font-size: 13px; }
@media (max-width: 540px) {
  body:has(.campus-settings[open]) .ujn-dock { visibility: hidden; }
  .campus-settings[open] { margin: auto auto 0; width: 100%; box-sizing: border-box; border-radius: var(--ujn-radius-lg) var(--ujn-radius-lg) 0 0; padding-bottom: env(safe-area-inset-bottom); }
  .campus-settings .settings-body { padding-inline: 17px; }
}
@media (max-width: 360px) {
  .campus-settings .mode-switch .el-button { padding-inline: 9px; }
  .campus-settings .theme-grid small { font-size: 12px; }
  .campus-settings .theme-grid { gap: 9px; }
}
</style>
