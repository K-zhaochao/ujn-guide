/* 全站共用一个搜索框。输入只查本地，显式提交才允许 AI 发送问题。 */
(function () {
  'use strict';

  const form = document.getElementById('pagefind-search-form');
  const input = document.getElementById('pagefind-search-input');
  const list = document.getElementById('pagefind-search-list');
  const meta = document.getElementById('pagefind-search-meta');
  if (!form || !input || !list || !meta) return;

  const siteRoot = new URL('../', document.currentScript?.src || document.baseURI).pathname;
  const panel = form.closest('.md-search');
  const scroll = panel?.querySelector('.md-search__scrollwrap');
  const toggle = document.getElementById('__search');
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
    const heading = item.querySelector('h1');
    heading.textContent = data.meta?.title || '无标题';
    if (data.meta?.section && data.meta.section !== heading.textContent) {
      const section = document.createElement('span');
      section.className = 'ujn-search-section';
      section.textContent = data.meta.section;
      heading.before(section);
    }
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

  function quickLinks(links) {
    const row = document.createElement('li');
    row.className = 'md-search-result__item ujn-search-direct';
    for (const link of links) {
      const a = document.createElement('a');
      a.className = 'md-search-result__link';
      a.href = link.url;
      const label = document.createElement('span');
      label.textContent = link.label;
      a.append(label, document.createTextNode(link.title));
      if (link.external) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.setAttribute('aria-label', link.label + ' ' + link.title + '，在新标签页打开');
        a.append(' ↗');
      }
      row.append(a);
    }
    return row;
  }

  // 入口到达就能点击。全文索引较慢或缺失时，仍保留导航功能。
  async function shortcuts(query, signal) {
    if (!window.UJNDirectory || query.length < 2) return [];
    try {
      const mod = await import('./campus-index.js?v=20261215-4');
      return signal.aborted ? [] : await mod.shortcuts(query);
    } catch {
      return [];
    }
  }

  function noPages(links) {
    if (links.length) {
      meta.textContent = '找到 ' + links.length + ' 个快捷入口';
    } else {
      meta.textContent = '未找到相关结果，试试换个关键词？';
      window.UJNHotSearch?.suggest('没找到？这些词也许更合适');
    }
  }

  function render(results, signal, query, destination) {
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
      // 只请求当前批摘要。优先显示完整标题或已确认的门牌页面，其余保留原排名。
      const settled = await Promise.allSettled(batch.map(async hit => hit.data()));
      if (signal.aborted) return;
      row.remove();
      const fragment = document.createDocumentFragment();
      const others = document.createDocumentFragment();
      for (const hit of settled) {
        if (hit.status !== 'fulfilled' || !hit.value) {
          failed++;
          continue;
        }
        const title = (hit.value.meta?.title || '').replace(/^[^\p{L}\p{N}]+/u, '');
        const item = resultItem(hit.value);
        const matches = title === query || item.firstElementChild.href === destination;
        (matches ? fragment : others).appendChild(item);
      }
      fragment.append(others);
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
    if (scroll) scroll.scrollTop = 0;
    meta.textContent = '输入关键词开始搜索';
    window.UJNAI?.updateModeIndicator();
  }

  async function run(query, askAI, confirmed) {
    const controller = new AbortController();
    current = controller;
    const { signal } = controller;
    meta.textContent = window.__pagefindReady ? '搜索中…' : '搜索索引加载中…';
    let direct = [];
    let empty = false;
    let started = false;
    const links = !askAI && Promise.resolve(confirmed || shortcuts(query, signal)).then(hits => {
      if (signal.aborted || !hits.length) return;
      // 慢网下，门牌号可能在全文查询启动后才确认。仅重查一次，保留已在阅读的列表和焦点。
      if (started && !confirmed && hits[0].exact && !scroll?.scrollTop && !list.contains(document.activeElement)) {
        clear();
        return run(query, false, hits);
      }
      direct = hits;
      list.prepend(quickLinks(hits));
      const hot = document.getElementById('pagefind-hot');
      if (hot) hot.hidden = true;
      if (empty) noPages(direct);
    });
    // 只限制等待精确词的时间。超时后先查全文，迟到的入口仍可补在列表前。
    let timer;
    const ready = !askAI && Promise.race([
      links, new Promise(resolve => { timer = setTimeout(resolve, 400); }),
    ]);
    try {
      const mod = await pagefind();
      if (signal.aborted) return;
      if (askAI) {
        window.UJNAI.updateModeIndicator();
        await window.UJNAI.answer(query, mod, controller);
      } else {
        await ready;
        if (signal.aborted) return;
        // Pagefind 在中文里会把「一教」分拆成两个字，导致命中大量无关的教育文件。
        // 只有已命中导航入口的门牌/电话号码才收窄全文查询，其他词保留默认分词。
        const exact = direct[0]?.exact;
        started = true;
        const response = await mod.search(exact ? '"' + exact + '"' : query, {});
        if (signal.aborted) return;
        empty = !response.results.length;
        if (empty) noPages(direct);
        else await render(response.results, signal, query, exact && direct[0].url);
      }
    } catch (error) {
      if (signal.aborted) return;
      meta.textContent = window.__pagefindReady ? '搜索出错，请稍后重试' : '搜索索引加载失败，请重试';
      console.error('Pagefind search error:', error);
    } finally {
      clearTimeout(timer);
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

  // Material 的全局 Tab 逻辑会关掉搜索，焦点却进了已经隐藏的控件。
  // 面板内按顺序切换焦点，其他键保留主题原有的搜索快捷键和方向键。
  panel?.addEventListener('keydown', event => {
    if (event.key === 'Tab') {
      event.stopPropagation();
      const controls = [...panel.querySelectorAll('input, button:enabled, a[href]')]
        .filter(el => el.tabIndex >= 0 && el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
      const first = controls[0];
      const last = controls.at(-1);
      if (first && (event.shiftKey ? event.target === first : event.target === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
      return;
    }
    if (event.target !== input && event.key !== 'Escape' &&
        !['ArrowDown', 'ArrowUp'].includes(event.key)) event.stopPropagation();
    // Material 的方向键循环只识别链接，将「加载更多」按钮接到末尾。
    const more = list.querySelector('#pagefind-search-more');
    if (!more) return;
    const last = more.parentElement.previousElementSibling?.querySelector('a') || input;
    let target;
    if (event.target === more) {
      if (event.key === 'ArrowUp') target = last;
      if (event.key === 'ArrowDown') target = input;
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

  // 首页入口和键盘快捷键共用顶栏搜索。单独记录来源，关闭后回到原位置。
  let opener;
  function openSearch(from) {
    opener = from;
    if (toggle && !toggle.checked) toggle.click();
    input.focus({ preventScroll: true });
    input.select();
  }
  if (toggle && panel) {
    const output = panel.querySelector('.md-search__output');
    const syncPanel = () => {
      output.inert = !toggle.checked;
      if (!toggle.checked && opener) {
        const previous = opener;
        opener = null;
        if (previous.isConnected) previous.focus({ preventScroll: true });
      }
    };
    toggle.addEventListener('change', syncPanel);
    syncPanel();
  }
  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-ujn-search]');
    if (trigger) openSearch(trigger);
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.target.closest?.('dialog[open]')) {
      event.preventDefault();
      if (toggle?.checked) input.focus();
      else openSearch(document.activeElement);
    }
  });

  // Material 可能已从链接的 ?q= 预填关键词，只在本地查询。
  if (input.value.trim()) search(false);
})();
