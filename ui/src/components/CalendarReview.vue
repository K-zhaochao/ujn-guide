<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { ArrowDown, Search } from '@element-plus/icons-vue';
import { normalize } from '../runtime.js';

const { data, school } = defineProps({ data: Object, school: Boolean });
const open = ref(school);
const query = ref('');
const step = 12;
const limit = ref(step);
const list = ref(null);
const expanded = ref('');
const searchable = computed(() => data.rows.length > 6 && !school);
const matches = computed(() => {
  if (!searchable.value || !query.value.trim()) return data.rows;
  const keyword = normalize(query.value);
  return data.rows.filter(row => normalize(row.title + ' ' + row.when).includes(keyword));
});
const selectAll = computed(() => matches.value.some(row => !data.keep.has(row.id)));
const range = dates => dates.length === 1 ? dates[0] : dates[0] + ' 至 ' + dates.at(-1);
watch(query, () => { limit.value = step; });
watch(searchable, active => { if (!active) query.value = ''; });

async function toggleDates(row, event) {
  const card = event.currentTarget.closest('.cal-choice');
  expanded.value = expanded.value === row.id ? '' : row.id;
  await nextTick();
  if (expanded.value) card?.scrollIntoView?.({ block: 'nearest' });
}

async function more() {
  const index = limit.value;
  limit.value += step;
  await nextTick();
  list.value?.querySelectorAll('input')[index]?.focus();
}
</script>

<template>
  <div v-if="data.rows.length" class="cal-checks" @input.stop @change.stop>
    <ElButton text class="cal-choose" data-choose-events aria-controls="cal-items" :aria-expanded="open"
              @click="open = !open">
      {{ school ? '选择校历标记' : '选择导出日程' }}
      <span>{{ data.keep.size }} / {{ data.rows.length }}</span>
      <ArrowDown aria-hidden="true" />
    </ElButton>
    <div id="cal-items" :hidden="!open">
      <ElInput v-if="searchable" v-model="query" :prefix-icon="Search" clearable
               aria-label="筛选待导出日程" placeholder="搜日程或时间" maxlength="64" autocomplete="off"
               @keydown.enter.prevent />
      <div class="cal-manage">
        <p v-if="query.trim()">隐藏的勾选项仍会导出。</p>
        <p v-else>{{ school ? '仅导出勾选的标记。' : '勾选后导出范围内所有场次。' }}</p>
        <ElButton v-if="matches.length" text data-cal-select @click="data.select(matches, selectAll)">
          {{ query.trim() ? (selectAll ? '选中匹配项' : '取消匹配项') : (selectAll ? '全选' : '取消全选') }}
        </ElButton>
        <ElButton v-else text @click="query = ''">清空筛选</ElButton>
      </div>
      <p v-if="!matches.length" role="status">没有匹配的日程。</p>
      <div ref="list" class="cal-check-list">
        <div v-for="row in matches.slice(0, limit)" :key="row.id" class="cal-choice">
          <label>
            <input type="checkbox" :checked="data.keep.has(row.id)" @change="data.select([row], $event.target.checked)" />
            <strong>{{ row.title }}</strong>
            <span>{{ row.when }}</span>
            <span v-if="row.dates">{{ range(row.dates) }}</span>
          </label>
          <ElButton v-if="row.dates?.length > 1" text :aria-expanded="expanded === row.id"
                    :aria-label="(expanded === row.id ? '收起' : '查看') + row.title + '的 ' + row.dates.length + ' 次日期'"
                    data-cal-expand @click="toggleDates(row, $event)">
            {{ expanded === row.id ? '收起' : row.dates.length + ' 次' }}<ArrowDown aria-hidden="true" />
          </ElButton>
          <div v-if="row.dates?.length > 1 && expanded === row.id" class="cal-dates">
            <time v-for="date in row.dates" :key="date" :datetime="date">{{ date }}</time>
          </div>
        </div>
      </div>
      <ElButton v-if="matches.length > limit" text class="cal-more" @click="more">
        继续查看（还有 {{ matches.length - limit }} 项）
      </ElButton>
    </div>
  </div>
</template>

<style scoped>
.cal-checks { font: 500 .72rem/1.55 var(--ujn-ui-font); color: var(--ujn-ink); min-width: 0; }
.cal-checks .el-button.is-text { padding: .2rem .32rem; color: var(--ujn-action); font-size: .7rem; }
.cal-checks .cal-choose.el-button.is-text, .cal-checks .cal-more.el-button { width: 100%; background: var(--ujn-page-bg); }
.cal-checks .cal-choose :deep(>span) { width: 100%; gap: .36rem; padding-inline: .34rem; }
.cal-choose span { margin-inline-start: auto; }
.cal-checks .el-button svg { width: .78rem; height: .78rem; margin-inline-start: .16rem; }
.cal-checks [aria-expanded=true] svg { transform: rotate(180deg); }
.cal-checks .el-input { margin-top: .44rem; }
.cal-manage { display: flex; align-items: center; gap: .34rem; justify-content: space-between; }
.cal-checks .cal-manage p { font-size: .66rem; line-height: 1.55; }
.cal-manage .el-button { flex: none; }
.cal-choice { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; border-top: 1px solid var(--ujn-border); }
.cal-choice label {
  grid-template-columns: auto 1fr;
  gap: .1rem .5rem;
  padding-block: .46rem;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.cal-choice label input {
  grid-row: 1 / 4;
  width: 1rem;
  height: 1rem;
  margin: .1rem 0 0;
  flex: none;
  accent-color: var(--ujn-action);
  scroll-margin-block: 4.5rem;
}
.cal-choice label span { grid-column: 2; color: var(--ujn-muted); font-size: .67rem; font-weight: 400; }
.cal-choice strong { color: var(--ujn-head); font-size: .75rem; }
.cal-dates {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(5rem, 1fr));
  gap: .32rem;
  padding: .52rem;
  margin: 0 0 .44rem;
  border-radius: var(--ujn-field);
  background: var(--ujn-soft);
  text-align: center;
  font-size: .68rem;
  font-variant-numeric: tabular-nums;
}
</style>
