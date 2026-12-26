import { nextTick, shallowReactive } from 'vue';
import { enhance, release } from './runtime.js';
import SearchAreas from './components/SearchAreas.vue';
import SearchResults from './components/SearchResults.vue';

const connected = new WeakSet();

export function connectSearch() {
  const filters = document.getElementById('ujn-search-filters');
  if (filters && !filters.dataset.campusComponent) {
    const items = [...filters.querySelectorAll('button[data-area]')].map(button => ({
      title: button.textContent.trim(), area: button.dataset.area, paths: button.dataset.paths,
      selected: button.getAttribute('aria-pressed') === 'true',
    }));
    if (items.length) enhance(filters, SearchAreas, { items, filters });
  }
  const list = document.getElementById('pagefind-search-list');
  if (!list || connected.has(list)) return;
  connected.add(list);
  // 只有本地搜索请求拥有这个 Vue 实例。换词、清空和主动提交 AI 前同步销毁。
  list.addEventListener('ujn-results', event => {
    const request = event.detail;
    const state = shallowReactive({ direct: [], rows: [], remaining: 0, busy: false, next: null });
    if (!enhance(list, SearchResults, { state })) return;
    request.signal.addEventListener('abort', () => release(list), { once: true });
    request.view = {
      direct(links) { state.direct = links; },
      pending() { state.busy = true; },
      append(batch, remaining, next) {
        state.rows = state.rows.concat(batch);
        state.next = next;
        state.remaining = remaining;
        state.busy = false;
        return nextTick();
      },
    };
  });
}
