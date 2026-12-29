<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue';
import { ElButton, ElInput } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import { listen, normalize } from '../runtime.js';
import SiteIcon from './SiteIcon.vue';

const props = defineProps({ menu: HTMLElement, dock: HTMLElement, page: HTMLElement });
const sheet = ref(null);
const field = ref(null);
const query = ref('');
const opened = ref(false);
const rows = shallowRef([]);
const current = ref('');
const matches = computed(() => {
  const terms = normalize(query.value).split(/\s+/);
  return rows.value.filter(item => terms.every(word => item.text.includes(word)));
});
const screen = window.matchMedia('(max-width: 900px)');

function entries() {
  // 从仍然可见的原目录项取标题，电话分组和正文的筛选结果始终同步。
  const visible = [];
  let parent = '';
  for (const link of props.menu.querySelectorAll('li a[href]')) {
    if (link.closest('[hidden]') || !link.hash) continue;
    let id;
    try { id = decodeURIComponent(link.hash.slice(1)); } catch { continue; }
    const target = document.getElementById(id);
    if (!target || !props.page.contains(target) || target.closest('[hidden],[data-service-hidden],dialog')) continue;
    const title = link.textContent.trim();
    const sub = link.parentElement.classList.contains('ujn-mobile-toc__sub');
    if (!sub) parent = title;
    const clean = title.replace(/^\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*\s+/u, '');
    visible.push({ id, title: clean, sub, target, href: link.hash, text: normalize(parent + ' ' + clean) });
  }
  return visible;
}

async function open() {
  if (sheet.value.open) return;
  query.value = '';
  rows.value = entries();
  const top = (document.querySelector('.md-header')?.getBoundingClientRect().bottom || 0) + 28;
  current.value = rows.value.filter(({ target }) =>
    target.getClientRects().length && target.getBoundingClientRect().top <= top).at(-1)?.id || '';
  opened.value = true;
  await nextTick();
  if (!sheet.value?.isConnected || !screen.matches) return;
  sheet.value.showModal();
  const active = sheet.value.querySelector('[aria-current=location]');
  if (active) active.scrollIntoView({ block: 'center' });
}
function select(item) {
  // 保留真实的 # 链接和浏览器历史。展开折叠段落，关闭弹窗后再把焦点移交标题。
  for (let node = item.target.parentElement; node && node !== props.page; node = node.parentElement) {
    if (node.tagName === 'DETAILS') node.open = true;
    if (node.classList.contains('tabbed-block')) {
      const group = node.closest('.tabbed-set');
      const index = [...node.parentElement.children].indexOf(node);
      const input = group?.querySelectorAll(':scope > input[type=radio]')[index];
      if (input && !input.checked) input.click();
    }
  }
  sheet.value.close();
  // 主题会拦截普通锚点并重新挂载整篇文章，刚输入的筛选词也会丢失。
  // 只更新当前文档的历史记录，链接仍可复制或在新标签页打开。
  if (location.hash !== item.href) {
    history.pushState(history.state, '', location.pathname + location.search + item.href);
    window.dispatchEvent(new Event('ujn-fragment'));
  }
  requestAnimationFrame(() => {
    const heading = item.target;
    if (!heading.isConnected) return;
    if (!heading.hasAttribute('tabindex')) {
      heading.tabIndex = -1;
      heading.addEventListener('blur', () => heading.removeAttribute('tabindex'), { once: true });
    }
    heading.focus({ preventScroll: true });
    heading.scrollIntoView?.({ block: 'start' });
  });
}
function keydown(event) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    sheet.value.querySelector('nav a')?.click();
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    sheet.value.querySelector('nav a')?.focus();
  } else if (event.key === 'Escape' && query.value) {
    event.preventDefault();
    query.value = '';
  }
}
function clear() {
  query.value = '';
  field.value?.focus();
}
function close() {
  opened.value = false;
  rows.value = [];
  query.value = '';
}
listen(screen, 'change', () => { if (!screen.matches) sheet.value?.close(); });
onBeforeUnmount(() => sheet.value?.close());
</script>

<template>
  <Teleport :to="dock">
    <button type="button" aria-haspopup="dialog" aria-controls="page-outline" data-open-outline @click="open">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 5h.3M9 5h11M4 12h.3M9 12h11M4 19h.3M9 19h11"/></svg>
      目录
    </button>
  </Teleport>
  <dialog id="page-outline" ref="sheet" class="ujn-dialog outline-sheet" aria-labelledby="outline-title"
          @keydown.stop @close="close" @click.self="sheet.close()">
    <div v-if="opened" class="outline-content">
      <header>
        <h2 id="outline-title">本页目录</h2>
        <span role="status">{{ matches.length }} 节</span>
        <button type="button" class="ujn-icon-button" aria-label="关闭目录" autofocus @click="sheet.close()">
          <SiteIcon name="close" />
        </button>
      </header>
      <ElInput v-if="rows.length > 5" ref="field" v-model="query" :prefix-icon="Search" clearable
               autocomplete="off" enterkeyhint="go" maxlength="70" placeholder="查找章节" aria-label="查找章节"
               @keydown="keydown" />
      <nav v-if="matches.length" aria-label="跳至本页章节">
        <a v-for="item in matches" :key="item.id" :href="item.href"
           :aria-current="item.id === current ? 'location' : undefined"
           :class="{ child: item.sub }" @click.exact.prevent.stop="select(item)">
          <span>{{ item.title }}</span>
          <small v-if="item.id === current">正在读</small>
          <SiteIcon v-else name="chevron" />
        </a>
      </nav>
      <div v-else class="outline-empty">
        <p>{{ rows.length ? '没有找到这一节。' : '当前筛选下没有可跳转的章节。' }}</p>
        <ElButton v-if="query" text type="primary" @click="clear">清除搜索</ElButton>
        <ElButton v-else text type="primary" @click="sheet.close()">返回正文</ElButton>
      </div>
    </div>
  </dialog>
</template>

<style>
@media screen and (max-width: 900px) {
  /* 弹窗入口挂载成功才让出正文顶部的空间。禁用脚本时仍可用原生目录。 */
  body:has(.ujn-dock [data-open-outline]) .md-typeset .ujn-page details.ujn-mobile-toc { display: none; }
}
.ujn-page .outline-sheet {
  width: min(100%, 31rem);
  max-height: 80dvh;
  margin: auto auto 0;
  border-radius: var(--ujn-radius-lg) var(--ujn-radius-lg) 0 0;
  font-family: var(--ujn-ui-font);
  overscroll-behavior: contain;
}
.outline-content { display: flex; flex-direction: column; max-height: 80dvh; padding-bottom: env(safe-area-inset-bottom); }
.outline-content > header { flex: none; justify-content: start; gap: .55rem; }
.outline-content header h2 { margin: 0; }
.outline-content header span { color: var(--ujn-muted); font-size: .7rem; }
.outline-content .ujn-icon-button { margin-left: auto; }
.outline-content .el-input { width: auto; margin: .65rem .9rem .3rem; }
.outline-content nav { padding: .35rem .8rem .8rem; overflow: auto; overscroll-behavior: contain; }
.outline-content nav a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 48px;
  padding: .46rem .55rem;
  border-bottom: 1px solid var(--ujn-border);
  gap: .65rem;
  color: var(--ujn-head);
  font-size: .77rem;
  line-height: 1.55;
  font-weight: 570;
  overflow-wrap: anywhere;
}
.outline-content nav a.child { padding-left: 1.4rem; font-size: .73rem; color: var(--ujn-muted); font-weight: 450; }
.outline-content nav a[aria-current] { background: var(--ujn-soft); border-radius: var(--ujn-field); color: var(--ujn-action); }
.outline-content nav svg { width: .8rem; height: .8rem; color: var(--ujn-muted); }
.outline-content nav small { opacity: 1; flex: none; font-size: .65rem; }
.outline-empty { text-align: center; padding: 1rem 1rem 2rem; }
</style>
