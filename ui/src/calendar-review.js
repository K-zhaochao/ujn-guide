import { h, shallowRef } from 'vue';
import { enhance, release } from './runtime.js';

// 挂在共享导出表单的摘要后。组件不可用时沿用原来的校历和课表导出，关闭即清空。
export async function calendarReview(dialog) {
  const summary = dialog?.querySelector('.cal-preview');
  if (!summary) return;
  try {
    const { default: CalendarReview } = await import('./components/CalendarReview.vue');
    if (!summary.isConnected) return;
    const host = document.createElement('div');
    const weeks = dialog.querySelector('[name=weeks]')?.closest('label');
    (weeks || summary).after(host);
    const data = shallowRef(null);
    const school = Boolean(summary.querySelector('[data-school-events]'));
    const excluded = new Set();
    const panel = {
      name: 'CalendarReview',
      render: () => data.value && h(CalendarReview, { data: data.value, school }),
    };
    if (!enhance(host, panel)) {
      host.remove();
      return;
    }
    if (school) summary.querySelector('[data-school-events]').replaceChildren();
    dialog.addEventListener('close', () => {
      data.value = null;
      excluded.clear();
      release(host);
      host.remove();
    }, { once: true });
    return (rows, refresh) => {
      // 改范围或切换类型不会自动勾回主动排除的课程。预览和下载使用同一份选中项。
      const keep = new Set(rows.filter(row => !excluded.has(row.id)).map(row => row.id));
      data.value = {
        rows, keep,
        select(items, checked) {
          for (const { id } of items) {
            if (checked) excluded.delete(id);
            else excluded.add(id);
          }
          refresh();
        },
      };
      return keep;
    };
  } catch (error) {
    console.warn('使用原有日历导出选项', error);
  }
}
