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
  const areas = () => [...(filters?.querySelectorAll('button') || [])];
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
    // 只保留高亮的文本片段。原文、用户输入和索引中的标签都不会作为 Vue 模板或 HTML 注入。
    const pieces = [];
    const decoder = document.createElement('textarea');
    let highlight = false;
    for (const token of text.slice(0, 250).split(/(<\/?mark>)/i)) {
      if (/^<\/?mark>$/i.test(token)) highlight = token[1] !== '/';
      else if (token) {
        decoder.innerHTML = token.replace(/</g, '&lt;');
        pieces.push({ text: decoder.value, highlight });
      }
    }
    return pieces;
  }

  function describe(data) {
    const url = new URL(data.url || siteRoot, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith(siteRoot) || url.username || url.password) return null;
    const rawTitle = data.meta?.title || '无标题';
    // 仅统一索引标题中的装饰，不改动原文、锚点、分数或正文里的提示。
    const label = text => text.replace(/^(?:[\u{1f300}-\u{1faff}✏✍✨⚖⚽⏰❓➕⏸☀☎]\ufe0f?\u200d?)+\s+(?=\S)/u, '');
    const title = label(rawTitle);
    const section = data.meta?.section === rawTitle ? '' : data.meta?.section;
    const pieces = data.excerpt ? excerpt(data.excerpt) :
      data.content ? [{ text: data.content.slice(0, 200), highlight: false }] : [];
    // 只使用 Pagefind 返回的同篇文章锚点。首页链接和跨站地址不作为小节。
    const parts = [];
    for (const part of data.sub_results || []) {
      if (!part?.title || label(part.title) === title || !part.url || !part.anchor) continue;
      let target;
      try { target = new URL(part.url, url); } catch { continue; }
      if (!target.hash || target.pathname !== url.pathname || target.origin !== url.origin ||
          target.search || target.username || target.password || parts.some(item => item.url === target.href)) continue;
      const sectionTitle = label(part.title);
      const link = { url: target.href, title: sectionTitle };
      if (part.title !== sectionTitle) link.original = part.title;
      parts.push(link);
      if (parts.length === 2) break;
    }
    return { title, decoration: rawTitle.slice(0, rawTitle.length - title.length), section, href: url.href, pieces, parts };
  }

  function resultItem(data) {
    const item = document.createElement('li');
    item.className = 'md-search-result__item';
    item.innerHTML = '<a class="md-search-result__link">' +
      '<article class="md-search-result__article md-search-result__article--document">' +
      '<h1 class="md-search-result__title"></h1></article></a>';
    item.firstElementChild.href = data.href;
    const heading = item.querySelector('h1');
    heading.textContent = data.title;
    if (data.decoration) {
      const mark = document.createElement('span');
      mark.className = 'ujn-ornament';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = data.decoration;
      heading.prepend(mark);
    }
    if (data.section) {
      const section = document.createElement('span');
      section.className = 'ujn-search-section';
      section.textContent = data.section;
      heading.before(section);
    }
    if (data.pieces.length) {
      const teaser = document.createElement('p');
      teaser.className = 'md-search-result__teaser';
      for (const piece of data.pieces) {
        if (piece.highlight) {
          const mark = document.createElement('mark');
          mark.textContent = piece.text;
          teaser.append(mark);
        } else teaser.append(piece.text);
      }
      heading.after(teaser);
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
      const mod = await import('./campus-index.js?v=20261227-1');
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

  // Vue 组件尚未到达、加载失败或被浏览器拦截时，沿用原生列表。两者共用同一次查询与分页。
  function resultsView(signal) {
    const detail = { signal };
    list.dispatchEvent(new CustomEvent('ujn-results', { detail }));
    if (detail.view) return detail.view;
    const row = document.createElement('li');
    row.className = 'md-search-result__item';
    const more = document.createElement('button');
    more.type = 'button';
    more.id = 'pagefind-search-more';
    more.className = 'md-search-result__link ujn-pill';
    row.append(more);
    return {
      direct: hits => list.prepend(quickLinks(hits)),
      pending() {
        more.disabled = true;
        more.textContent = '加载中…';
      },
      append(batch, remaining, next) {
        row.remove();
        list.append(...batch.map(resultItem));
        if (!remaining) return;
        more.disabled = false;
        more.textContent = '加载更多（剩余 ' + remaining + ' 条）';
        more.onclick = next;
        list.append(row);
      },
    };
  }

  function render(results, signal, query, destination, view) {
    let offset = 0;
    let failed = 0;
    let busy = false;
    async function nextBatch() {
      if (signal.aborted || busy || offset >= results.length) return;
      const focusNext = document.activeElement?.id === 'pagefind-search-more';
      const previous = list.querySelectorAll('.md-search-result__article').length;
      busy = true;
      view.pending();
      const batch = results.slice(offset, offset + batchSize);
      const settled = await Promise.allSettled(batch.map(async hit => describe(await hit.data())));
      if (signal.aborted) return;
      const priority = [], others = [];
      for (const hit of settled) {
        if (hit.status !== 'fulfilled' || !hit.value) {
          failed++;
          continue;
        }
        const title = hit.value.title.replace(/^[^\p{L}\p{N}]+/u, '');
        const matches = title === query || hit.value.href === destination;
        (matches ? priority : others).push(hit.value);
      }
      offset += batch.length;
      meta.textContent = '共 ' + results.length + ' 条结果' + (failed ? '，其中 ' + failed + ' 条加载失败' : '');
      await view.append(priority.concat(others), results.length - offset, nextBatch);
      if (signal.aborted) return;
      busy = false;
      if (focusNext) {
        const first = list.querySelectorAll('.md-search-result__article')[previous]?.closest('a');
        (first || list.querySelector('#pagefind-search-more') || input).focus();
      }
    }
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
    const view = !askAI && resultsView(signal);
    const selected = areas().find(button => button.dataset.area === area);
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
      view.direct(hits);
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
        else await render(response.results, signal, query, exact && direct[0].url, view);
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
    if (filters?.dataset.campusComponent) filters.dispatchEvent(new CustomEvent('ujn-search-area', { detail: value }));
    else for (const button of areas()) button.setAttribute('aria-pressed', String(button.dataset.area === value));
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
  function followResult(event) {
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
  }
  list.addEventListener('click', followResult);
  panel?.querySelector('[data-search-start]')?.addEventListener('click', followResult);
  function openSearch(from) {
    // 从正文空白处按快捷键时 body 不能接收焦点，关闭后交给可见的页头按钮。
    opener = from === document.body ? document.querySelector('.md-header [data-ujn-open-search]') : from;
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
      // inert 延后一帧才会让内部控件失焦。快速再次按快捷键时不能由旧面板拦下事件。
      if (!toggle.checked && panel.contains(document.activeElement)) document.activeElement.blur();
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
    // Vue 关闭抽屉后会立即卸载搜索按钮。用事件开始时的路径找到仍在页头的入口。
    const fromMenu = event.composedPath().some(node => node.hasAttribute?.('data-menu-body'));
    openSearch(fromMenu ? document.querySelector('[data-ujn-menu]') : trigger);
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
