/* 全站共用一个搜索框。输入只查本地，显式提交才允许 AI 发送问题。 */
(function () {
  'use strict';

  const form = document.getElementById('pagefind-search-form');
  const input = document.getElementById('pagefind-search-input');
  const list = document.getElementById('pagefind-search-list');
  const meta = document.getElementById('pagefind-search-meta');
  if (!form || !input || !list || !meta) return;

  const siteRoot = new URL('../', document.currentScript?.src || document.baseURI).pathname;
  const batchSize = 10;
  let loading;
  let debounce;
  let current;

  // 从脚本地址定位站点根目录，支持部署到子路径。多个输入共用一次初始化。
  async function pagefind() {
    if (window.__pagefindReady) return window.__pagefindMod;
    if (!loading) {
      loading = import(siteRoot + 'pagefind/pagefind.js').then(async mod => {
        await mod.options({ basePath: siteRoot + 'pagefind/', baseUrl: siteRoot });
        await mod.init();
        window.__pagefindMod = mod;
        window.__pagefindReady = true;
        return mod;
      }).catch(error => {
        loading = null;
        throw error;
      });
    }
    return loading;
  }

  function resultItem(data) {
    const item = document.createElement('li');
    item.className = 'md-search-result__item';
    item.innerHTML = '<a class="md-search-result__link">' +
      '<article class="md-search-result__article md-search-result__article--document">' +
      '<h1 class="md-search-result__title"></h1></article></a>';
    item.firstElementChild.href = data.url || siteRoot;
    item.querySelector('h1').textContent = data.meta?.title || '无标题';
    if (data.excerpt || data.content) {
      const teaser = document.createElement('p');
      teaser.className = 'md-search-result__teaser';
      // 仅保留 Pagefind 的 <mark> 高亮，纯文本回退不解析为 HTML。
      if (data.excerpt) {
        teaser.innerHTML = data.excerpt.slice(0, 250).replace(/<(?!\/?mark>)[^>]*>/gi, '');
      } else {
        teaser.textContent = data.content.slice(0, 200);
      }
      item.querySelector('article').appendChild(teaser);
    }
    return item;
  }

  function render(results, signal) {
    if (!results.length) {
      meta.textContent = '未找到相关结果，试试换个关键词？';
      window.UJNHotSearch?.suggest('没找到？这些词也许更合适');
      return;
    }

    let offset = 0;
    let failed = 0;
    const row = document.createElement('li');
    row.className = 'md-search-result__item';
    const more = document.createElement('button');
    more.type = 'button';
    more.id = 'pagefind-search-more';
    more.className = 'md-search-result__link ujn-pill';
    row.appendChild(more);

    async function nextBatch() {
      if (signal.aborted || more.disabled) return;
      const focusNext = document.activeElement === more;
      more.disabled = true;
      more.textContent = '加载中…';
      const batch = results.slice(offset, offset + batchSize);
      // data() 才会取摘要分片。保留原始排名，某个分片失败也不影响其余条目。
      const settled = await Promise.allSettled(batch.map(async hit => hit.data()));
      if (signal.aborted) return;
      row.remove();
      const fragment = document.createDocumentFragment();
      for (const hit of settled) {
        if (hit.status === 'fulfilled' && hit.value) fragment.appendChild(resultItem(hit.value));
        else failed++;
      }
      const firstLink = fragment.querySelector('a');
      list.appendChild(fragment);
      offset += batch.length;
      meta.textContent = '共 ' + results.length + ' 条结果' + (failed ? '，其中 ' + failed + ' 条加载失败' : '');
      if (offset < results.length) {
        more.disabled = false;
        more.textContent = '加载更多（剩余 ' + (results.length - offset) + ' 条）';
        list.appendChild(row);
      }
      if (focusNext) (firstLink || (row.isConnected ? more : input)).focus();
    }

    more.addEventListener('click', nextBatch);
    return nextBatch();
  }

  function clear() {
    clearTimeout(debounce);
    current?.abort();
    current = null;
    list.replaceChildren();
    meta.textContent = '输入关键词开始搜索';
    window.UJNAI?.updateModeIndicator();
  }

  async function run(query, askAI) {
    const controller = new AbortController();
    current = controller;
    const { signal } = controller;
    meta.textContent = window.__pagefindReady ? '搜索中…' : '搜索索引加载中…';
    try {
      const mod = await pagefind();
      if (signal.aborted) return;
      if (askAI) {
        window.UJNAI.updateModeIndicator();
        await window.UJNAI.answer(query, mod, controller);
      } else {
        const response = await mod.search(query, {});
        if (!signal.aborted) await render(response.results, signal);
      }
    } catch (error) {
      if (signal.aborted) return;
      meta.textContent = window.__pagefindReady ? '搜索出错，请稍后重试' : '搜索索引加载失败，请重试';
      console.error('Pagefind search error:', error);
    }
  }

  function search(submitted) {
    // 在输入时立即作废旧搜索，不能等到防抖结束或新请求返回后再处理。
    clear();
    const query = input.value.trim();
    if (!query) return;
    if (submitted) run(query, window.UJNAI?.enabled());
    else debounce = setTimeout(() => run(query, false), 250);
  }

  input.addEventListener('input', () => search(false));
  form.addEventListener('reset', () => {
    clear();
    input.focus();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    search(true);
  });

  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    // 中文输入法的确认键不能触发跳转或提交。
    if (event.isComposing || event.keyCode === 229) {
      event.stopPropagation();
      return;
    }
    // 本地结果已存在时仍由 Material 的 Enter 打开第一条。
    if (!window.UJNAI?.enabled() && list.querySelector('a')) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) search(true);
  });

  // Material 的方向键循环只识别链接，将「加载更多」按钮接到末尾。
  form.closest('.md-search')?.addEventListener('keydown', event => {
    const more = list.querySelector('#pagefind-search-more');
    if (!more) return;
    const last = more.parentElement.previousElementSibling?.querySelector('a') || input;
    let target;
    if (event.target === more) {
      if (event.key === 'ArrowUp') target = last;
      if (event.key === 'ArrowDown') target = input;
      if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
    } else if ((event.target === last && event.key === 'ArrowDown') ||
               (event.target === input && event.key === 'ArrowUp')) {
      target = more;
    }
    if (target) {
      event.preventDefault();
      event.stopPropagation();
      target.focus();
    }
  });

  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'k') {
      event.preventDefault();
      input.focus();
    }
  });

  // Material 可能已从链接的 ?q= 预填关键词，只在本地查询。
  if (input.value.trim()) search(false);
})();
