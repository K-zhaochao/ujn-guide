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
  const filters = document.getElementById('ujn-search-filters');
  const areas = [...(filters?.querySelectorAll('button') || [])];
  let area = '';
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

  function excerpt(text) {
    // 全文摘要只允许高亮标记。解码实体时将尖括号也视为文本，避免解析其他标签。
    const fragment = document.createDocumentFragment();
    const decoder = document.createElement('textarea');
    let highlighted = false;
    for (const token of text.slice(0, 250).split(/(<\/?mark>)/i)) {
      if (/^<\/?mark>$/i.test(token)) {
        highlighted = token[1] !== '/';
      } else if (token) {
        decoder.innerHTML = token.replace(/</g, '&lt;');
        if (highlighted) {
          const mark = document.createElement('mark');
          mark.textContent = decoder.value;
          fragment.append(mark);
        } else fragment.append(decoder.value);
      }
    }
    return fragment;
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
        teaser.append(excerpt(data.excerpt));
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
      const mod = await import('./campus-index.js?v=20261226-3');
      return signal.aborted ? [] : await mod.shortcuts(query);
    } catch {
      return [];
    }
  }

  function noPages(links) {
    if (links.length) {
      meta.textContent = '找到 ' + links.length + ' 个快捷入口';
    } else if (area) {
      meta.textContent = '「' + area + '」没有匹配内容，试试切换到全部。';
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
    const selected = areas.find(button => button.dataset.area === area);
    const links = !askAI && Promise.resolve(confirmed || shortcuts(query, signal)).then(hits => {
      if (area && selected) hits = hits.filter(hit => hit.external || hit.area ? area === (hit.area || '地点')
        : selected.dataset.paths.split(' ').some(dir => new URL(hit.url, location.href).pathname.includes('/' + dir + '/')));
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
        const response = await mod.search(exact ? '"' + exact + '"' : query, area ? { filters: { area } } : {});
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

  function setArea(value) {
    area = value;
    for (const button of areas) button.setAttribute('aria-pressed', String(button.dataset.area === value));
  }

  function search(submitted, immediate = false) {
    // 在输入时立即作废旧搜索，不能等到防抖结束或新请求返回后再处理。
    clear();
    const query = input.value.trim();
    const local = !window.UJNAI?.enabled();
    if (filters) filters.hidden = !query || !local;
    if (!query || !local) setArea('');
    if (!query) return;
    if (submitted || immediate) run(query, submitted && !local);
    else debounce = setTimeout(() => run(query, false), 250);
  }

  filters?.addEventListener('click', event => {
    const button = event.target.closest('button[data-area]');
    if (!button || button.dataset.area === area) return;
    setArea(button.dataset.area);
    search(false, true);
  });
  input.addEventListener('input', event => {
    if (event.isComposing) clear();
    else search(false);
  });
  input.addEventListener('compositionend', () => search(false));
  form.addEventListener('reset', () => {
    clear();
    setArea('');
    if (filters) filters.hidden = true;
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
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    const first = list.querySelector('a[href]');
    if (!window.UJNAI?.enabled() && first) first.click();
    else search(true);
  });

  // 快捷入口、普通结果和分页按钮共享方向键顺序。Tab 还可进入筛选与 AI 控件。
  panel?.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSearch();
      return;
    }
    if (event.key === 'Tab') {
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
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      const controls = [input, ...list.querySelectorAll('a[href], #pagefind-search-more:enabled')];
      const index = controls.indexOf(event.target);
      if (index < 0 || controls.length < 2) return;
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      controls[(index + direction + controls.length) % controls.length].focus();
    }
  });

  // 首页入口和键盘快捷键共用顶栏搜索。单独记录来源，关闭后回到原位置。
  let opener;
  let openedOn;
  function closeSearch() {
    openedOn = null;
    if (toggle?.checked) toggle.click();
  }
  panel?.querySelectorAll('[data-close-search]').forEach(button => button.addEventListener('click', closeSearch));
  list.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
    // 打开站内结果时焦点跟随新内容。回到原入口仅适用于主动关闭搜索。
    if (link.origin === location.origin && link.target !== '_blank') opener = null;
    // Material 在手机上固定正文，关闭约 100 ms 后才按 top 恢复原位置。
    // 在执行站内跳转之前解除固定，避免旧位置覆盖新页面或同页锚点。
    const body = document.body;
    if (link.origin === location.origin && link.target !== '_blank' && body.hasAttribute('data-md-scrolllock')) {
      const offset = -parseFloat(body.style.top);
      body.removeAttribute('data-md-scrolllock');
      body.style.top = '';
      if (offset > 0) window.scrollTo({ top: offset, behavior: 'instant' });
    }
    closeSearch();
    // 首次在专业查询页打开全站检索时，主题可能会把当前页再请求一遍。
    // 已加载的查询框就地接收检索词，保留已选专业和当前页面的键盘焦点。
    if (link.origin === location.origin && link.pathname === location.pathname &&
        link.target !== '_blank' && link.hash.startsWith('#find=') &&
        document.querySelector('[data-program-controls]:not([hidden]), [data-transfer-controls]:not([hidden])')) {
      event.preventDefault();
      event.stopPropagation();
      history.replaceState(history.state, '', location.pathname + location.search + link.hash);
      window.dispatchEvent(new Event('ujn-fragment'));
    }
  });
  function openSearch(from) {
    opener = from;
    openedOn = location.href;
    if (toggle && !toggle.checked) toggle.click();
    input.focus({ preventScroll: true });
    input.select();
  }
  if (toggle && panel) {
    const output = panel.querySelector('.md-search__output');
    // Material 在导航结束后延迟模拟点击来收起旧搜索框。若已在新地址主动打开并
    // 正在输入，不让上一次导航打断它。返回、遮罩、结果跳转和显式关闭仍然有效。
    toggle.addEventListener('click', event => {
      if (!event.isTrusted && !toggle.checked && openedOn === location.href &&
          panel.contains(document.activeElement)) event.preventDefault();
    });
    const syncPanel = () => {
      output.inert = !toggle.checked;
      panel.inert = !toggle.checked;
      if (!toggle.checked) openedOn = null;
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
    const trigger = event.target.closest('[data-ujn-search], [data-ujn-open-search]');
    if (!trigger) return;
    openSearch(trigger);
    if (trigger.dataset.query) {
      setArea('');
      input.value = trigger.dataset.query;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || document.querySelector('[data-ujn-menu][aria-expanded=true]') ||
        event.target.closest?.('dialog[open], [role="dialog"]')) return;
    const quick = !event.ctrlKey && !event.metaKey && !event.shiftKey && ['/', 's', 'f'].includes(event.key) &&
      !event.target.closest?.('input, textarea, select, [contenteditable], [role="textbox"]');
    if (quick || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
      event.preventDefault();
      if (toggle?.checked) input.focus();
      else openSearch(document.activeElement);
    }
  });

  // 支持已有的 ?q= 站内搜索链接，只做本地查询，绝不自动向 AI 提交。
  const preset = new URLSearchParams(location.search).get('q');
  if (preset && !input.value) {
    input.value = preset;
    openSearch(document.activeElement);
  }
  if (input.value.trim()) search(false);
})();
