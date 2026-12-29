<script setup>
import { computed, nextTick, ref, shallowRef } from 'vue';
import { ElButton } from 'element-plus';
import { FolderOpened } from '@element-plus/icons-vue';
import { listen } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ api: Object });
const { api } = props;
const restoring = ref(location.hash === '#restore');
const file = ref(null);
const status = ref(null);
const inputName = ref('');
const loading = ref(false);
const message = ref('');
const error = ref(false);
const chosen = ref([]);
const view = shallowRef(null);
const rows = computed(() => view.value.rows);
const selectable = computed(() => rows.value.filter(row => row.count));
const review = computed(() => selectable.value.filter(row => !row.choose));
const all = computed(() => chosen.value.length === selectable.value.length);
const empty = computed(() => !restoring.value && !rows.value.length);
const priorKeys = computed(() => review.value.filter(row => chosen.value.includes(row.key) &&
  view.value.preview.local[row.key].length).map(row => row.key));
let incoming;
let revision = 0;

function show(text = '', failed = false) {
  message.value = text;
  error.value = failed;
}
function resetChoice() {
  chosen.value = rows.value.filter(row => row.choose).map(row => row.key);
  show();
}
function render() {
  view.value = api.viewData(restoring.value, incoming);
  resetChoice();
  if (rows.value.length && !selectable.value.length) show('这些记录已在本机，无需重复恢复。');
}
function mode(value) {
  if (restoring.value === value) return;
  revision++;
  restoring.value = value;
  loading.value = false;
  incoming = null;
  inputName.value = '';
  render();
}
function switchTo(value, focus = false) {
  mode(value);
  history.replaceState(history.state, '', location.pathname + location.search + (value ? '#restore' : ''));
  if (focus) nextTick(() => api.root.querySelector('[data-backup-pick]')?.focus({ preventScroll: true }));
}
function toggleAll() {
  chosen.value = all.value ? [] : selectable.value.map(row => row.key);
  show();
}
async function read(files) {
  if (!restoring.value || !files?.length) return;
  const run = ++revision;
  incoming = null;
  render();
  const [chosenFile, extra] = files;
  file.value.value = '';
  inputName.value = '';
  if (extra) {
    loading.value = false;
    show('请一次选择一个备份文件。', true);
    return;
  }
  inputName.value = chosenFile.name;
  loading.value = true;
  show('正在读取备份…');
  try {
    const data = await api.readFile(chosenFile);
    if (!api.root.isConnected || run !== revision) return;
    incoming = data;
    render();
  } catch (reason) {
    if (run === revision) show(reason.message || '无法读取备份，请重新选择文件。', true);
  } finally {
    if (run === revision) loading.value = false;
  }
}
function download(keys) {
  try {
    api.download(keys);
    show('备份文件已生成，请保存到自己的安全位置。');
  } catch (reason) { show(reason.message, true); }
}
async function apply() {
  if (!chosen.value.length || loading.value) return;
  if (!restoring.value) download(chosen.value);
  else {
    try {
      const count = api.applyRestore(view.value.preview, chosen.value);
      render();
      show('已恢复 ' + count + ' 类内容，未选中的记录保持不变。');
    } catch (reason) {
      render();
      show(reason.message, true);
    }
  }
  await nextTick();
  if (restoring.value) status.value?.focus({ preventScroll: true });
  status.value?.scrollIntoView?.({ block: 'nearest' });
}
listen(api.root, 'backuplocation', () => mode(location.hash === '#restore'));
listen(api.root, 'recordschange', () => {
  // 恢复中的预览不自动更新。写入前由 applyRestore 核对，避免勾选状态与真实数据不符。
  if (restoring.value) return;
  const prior = chosen.value;
  render();
  chosen.value = prior.filter(key => selectable.value.some(row => row.key === key));
});
render();
</script>

<template>
  <div class="ujn-switch" role="group" aria-label="选择备份操作">
    <button type="button" data-operation="export" :aria-pressed="!restoring" @click="switchTo(false)">导出备份</button>
    <button id="restore" type="button" data-operation="restore" :aria-pressed="restoring" @click="switchTo(true)">恢复备份</button>
  </div>
  <div data-backup-ready>
    <div v-if="empty" data-backup-empty>
      <SiteIcon name="bookmark" />
      <strong>{{ api.empty }}</strong>
      <p class="backup-muted">{{ api.help }}</p>
      <ElButton type="primary" data-backup-start @click="switchTo(true, true)">从已有备份恢复</ElButton>
    </div>
    <template v-else>
      <div class="backup-heading">
        <strong data-backup-title>{{ view.title }}</strong>
        <ElButton v-if="selectable.length" text data-backup-all @click="toggleAll">{{ all ? '取消全选' : '全选' }}</ElButton>
      </div>
      <div v-if="restoring" data-backup-select @dragover.prevent @drop.prevent="read($event.dataTransfer.files)">
        <input ref="file" type="file" data-backup-file hidden accept="application/json,.json" @change="read($event.target.files)">
        <ElButton data-backup-pick :icon="FolderOpened" :disabled="loading" @click="file.click()">
          {{ inputName ? '重新选择文件' : '选择备份文件' }}
        </ElButton>
        <div>
          <strong data-backup-name>{{ inputName || api.defaultName }}</strong>
          <p class="backup-muted">{{ api.hint }}</p>
          <small class="backup-muted drop-hint">可将单个文件拖放至此，最大 8 MiB。</small>
        </div>
      </div>
      <div v-if="review.length" class="backup-alert">
        <strong>{{ review.length }} 类记录需要核对</strong>
        <p>时间重叠或需替换本机设置的项目已默认取消勾选。</p>
        <ElButton text data-safe-selection @click="resetChoice">只选无冲突项</ElButton>
        <ElButton v-if="priorKeys.length" text data-backup-prior @click="download(priorKeys)">先备份对应的本机记录</ElButton>
      </div>
      <div v-if="rows.length" class="backup-list" role="group" aria-label="需要处理的记录" data-backup-list>
        <div v-for="row in rows" :key="row.key" class="backup-item">
          <label>
            <SiteIcon :name="api.labels[row.key].icon" />
            <span>
              <strong>{{ api.labels[row.key].title }}</strong>
              <small>{{ row.message }}</small>
            </span>
            <input v-model="chosen" type="checkbox" :value="row.key" :disabled="!row.count" @change="show()">
          </label>
          <details v-if="row.conflicts.length">
            <summary>{{ row.conflicts.length }} 项时间重叠，展开核对</summary>
            <p v-for="(conflict, i) in row.conflicts" :key="i">{{ conflict }}</p>
          </details>
        </div>
      </div>
      <div v-if="rows.length" data-backup-bottom>
        <ElButton data-backup-apply :disabled="!chosen.length" @click="apply">
          {{ restoring ? '确认恢复' : '下载备份' }}{{ chosen.length ? '（' + chosen.length + ' 类）' : '' }}
        </ElButton>
        <p class="backup-muted" data-backup-rule>{{ view.rule }}</p>
      </div>
    </template>
  </div>
  <p ref="status" data-backup-status :class="{ 'backup-error': error }" tabindex="-1" role="status" aria-atomic="true">{{ message }}</p>
</template>

<style>
.ujn-backup[data-campus-component] .el-button { min-height: 44px; font-size: .73rem; }
.ujn-backup[data-campus-component] .el-button.is-text { background: transparent; padding-inline: .36rem; }
.ujn-backup[data-campus-component] .el-button.is-disabled { opacity: .74; }
.ujn-backup[data-campus-component] [data-backup-status]:empty { margin: 0; padding: 0; }
.ujn-backup .backup-alert {
  margin-bottom: .68rem;
  padding: .6rem .7rem .15rem;
  background: var(--ujn-surface);
  border: 1px solid var(--ujn-border);
  border-left: 3px solid var(--ujn-teal);
  border-radius: var(--ujn-field);
}
.ujn-backup .backup-alert p { margin: .18rem 0 0; color: var(--ujn-muted); font-size: .69rem; }
.ujn-backup .backup-alert .el-button.is-text { margin: 0 .6rem 0 0; padding: 0; font-size: .68rem; }
@media (pointer: coarse) { .ujn-backup .drop-hint { display: none; } }
</style>
