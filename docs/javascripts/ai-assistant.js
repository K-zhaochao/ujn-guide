/**
 * AI 问答助手 — 前端 JavaScript
 * ====================================
 * 集成到 MkDocs Material + Pagefind 搜索中。
 * 
 * 功能：
 *   - AI 增强搜索开关
 *   - 三级模式：纯本地搜索 / 免费共享 AI / 自带 Key
 *   - AI 回答与全文检索结果分标签页展示
 *   - 流式输出 AI 回答
 *   - 免费额度显示与限流提示
 */

(function () {
  'use strict';

  // ==================== 配置 ====================
  // 仅使用构建时提供的 HTTPS 入口。站点标识是公开信息，不在这里放服务商凭据。
  const config = document.currentScript?.dataset || {};
  function endpoint() {
    try {
      const url = new URL(config.aiWorker);
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
          !/^[a-z0-9._-]{1,128}$/i.test(config.aiPublicId || '') || /^REPLACE_/i.test(config.aiPublicId)) return '';
      return url.href.replace(/\/+$/, '') + '/api/chat';
    } catch { return ''; }
  }
  const CONFIG = {
    WORKER_URL: endpoint(),
    PUBLIC_ID: config.aiPublicId,
    STORAGE_KEY: 'ujn_ai_config',
    // 流式文字刷新间隔（ms）
    STREAM_FLUSH_INTERVAL: 50,
  };

  let lastNonOffMode = CONFIG.WORKER_URL ? 'free' : 'byok';
  let sessionSettings;

  // ==================== AI 供应商配置 ====================
  const PROVIDERS = {
    deepseek: {
      name: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      docs: 'https://platform.deepseek.com/api_keys',
    },
    openai: {
      name: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      docs: 'https://platform.openai.com/api-keys',
    },
    dashscope: {
      name: '通义千问',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-turbo',
      docs: 'https://bailian.console.aliyun.com/?apiKey=1',
    },
    openrouter: {
      name: 'OpenRouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'deepseek/deepseek-chat',
      docs: 'https://openrouter.ai/keys',
    }
  };

  // 兼容旧版已保存在设备上的设置。不把无法识别来源的 Key 交给默认服务商。
  function readSettings(storage) {
    try {
      const value = JSON.parse(window[storage].getItem(CONFIG.STORAGE_KEY));
      if (typeof value?.provider !== 'string' || !Object.hasOwn(PROVIDERS, value.provider)) return;
      const apiKey = typeof value.apiKey === 'string' ? value.apiKey.trim() : '';
      const mode = (value.mode === 'byok' && apiKey) || (value.mode === 'free' && CONFIG.WORKER_URL)
        ? value.mode : 'off';
      return { mode, provider: value.provider, apiKey, remember: !!apiKey && storage === 'localStorage' };
    } catch { /* 禁用了存储或旧数据损坏时仍然可以本地检索。 */ }
  }
  const Settings = {
    get() {
      return sessionSettings || readSettings('sessionStorage') || readSettings('localStorage') ||
        { mode: 'off', provider: 'deepseek', apiKey: '', remember: false };
    },
    save(settings) {
      const tabOnly = settings.apiKey && !settings.remember;
      // 会话内的设置优先。更改保存范围时只清理本站的 AI 设置。
      sessionSettings = settings;
      let stored = true;
      try {
        if (tabOnly) localStorage.removeItem(CONFIG.STORAGE_KEY);
        else localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(settings));
      } catch { stored = false; }
      try {
        if (tabOnly) sessionStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(settings));
        else sessionStorage.removeItem(CONFIG.STORAGE_KEY);
      } catch { stored = false; }
      return stored;
    },
    setMode(mode) {
      this.save({ ...this.get(), mode });
    },
  };

  // 设备上保存的设置在其他标签页被删除时，同步停用旧凭据。
  window.addEventListener('storage', event => {
    if ((event.key && event.key !== CONFIG.STORAGE_KEY) || readSettings('sessionStorage')) return;
    // 另一个页面开启问答，不代表正在本页输入的用户同意提交给模型。
    sessionSettings = { ...(readSettings('localStorage') || { provider: 'deepseek', apiKey: '', remember: false }), mode: 'off' };
    document.getElementById('ai-settings-panel')?.close();
    refreshSearch();
  });

  // ==================== Free AI（Level 1）：调 Worker ====================
  async function askFreeAI(question, context, signal) {
    if (!CONFIG.WORKER_URL) return { type: 'error', message: '本站未开启共享 AI，可直接查看相关文档。' };
    const response = await fetch(CONFIG.WORKER_URL, {
      method: 'POST',
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        'X-Access-Token': CONFIG.PUBLIC_ID,
      },
      body: JSON.stringify({ question, context }),
    });

    if (response.status === 429) {
      const data = await response.json();
      return { type: 'error', error: data.error, message: data.message, quota: data.quota };
    }

    if (!response.ok) {
      return { type: 'error', message: 'AI 服务暂时不可用，请稍后重试。' };
    }

    return { type: 'stream', body: response.body };
  }

  // ==================== BYOK（Level 2）：调用户自己的 API ====================
  async function askBYOK(question, context, settings, signal) {
    const provider = PROVIDERS[settings.provider];
    const systemPrompt = `你是"济南大学校园通"的 AI 助手，专门回答关于济南大学校园生活、学业、制度的问题。

核心原则：
1. 根据参考资料回答问题。若资料不完整或条款冲突，请明确说明并引导读者核实。
2. 回答结尾用 📚 来源: 《文档标题》的格式标注信息来源。
3. 回答简洁明了，使用中文口语化表达，像学长学姐在说话。
4. 如果用户的问题与济南大学无关，礼貌地说明你只回答校园相关问题。
5. 不要编造信息。

参考资料：
${context}`;

    const response = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: 'POST',
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: provider.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: question }
        ],
        max_tokens: 2048,
        stream: true,
      }),
    });

    if (!response.ok) {
      // 某些服务商会在错误中回显密钥片段。页面只展示概括后的说明。
      const message = [401, 403].includes(response.status) ? '服务商未接受此 Key，请核对服务商、Key 和权限。'
        : response.status === 429 ? '服务商限制了本次请求，请核对账户额度或稍后再试。'
        : 'AI 服务暂时无法响应，请先查看相关文档。';
      return { type: 'error', message };
    }

    return { type: 'stream', body: response.body };
  }

  // ==================== 轻量级 Markdown 渲染 ====================
  function renderMarkdown(text) {
    if (!text) return '';
    // 转义 HTML
    var html = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // 代码块 (```) — 必须在其他行内规则之前处理
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, function (_, lang, code) {
      return '<pre><code class="language-' + lang + '">' + code.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</code></pre>';
    });

    // 行内代码
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

    // 加粗
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    // 斜体
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

    // 链接 [text](url) — 仅允许 http/https，且 URL 不含引号、尖括号或空白（防 javascript: 与属性注入）
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_, text, url) {
      var safe = String(url).trim();
      if (!/^https?:\/\/[^\s"'<>]+$/i.test(safe)) return '[' + text + '](' + url + ')';
      return '<a href="' + safe + '" target="_blank" rel="noopener noreferrer">' + text + '</a>';
    });

    // 无序列表项（- 或 * 开头）
    html = html.replace(/^(?:[-*])\s+(.+)$/gm, '<li>$1</li>');

    // 有序列表项（数字. 开头）
    html = html.replace(/^(\d+)\.\s+(.+)$/gm, '<li>$2</li>');

    // 将连续的 <li> 包裹在 <ul> 或 <ol> 中
    html = html.replace(/((?:<li>.*?<\/li>\n?)+)/g, function (match) {
      return '<ul>' + match + '</ul>';
    });

    // 段落（双换行分割）
    var paragraphs = html.split(/\n\n+/);
    html = paragraphs.map(function (p) {
      p = p.trim();
      if (!p) return '';
      // 已经是块级元素的不再包裹 <p>
      if (/^<(?:ul|ol|li|pre|blockquote|h[1-6])/.test(p)) return p;
      return '<p>' + p.replace(/\n/g, '<br>') + '</p>';
    }).join('\n');

    return html;
  }

  // ==================== 流式渲染 ====================
  async function renderStream(reader, outputEl, signal) {
    const decoder = new TextDecoder();
    let buffer = '';
    let rawText = '';
    let timedOut = false;
    let timer;
    let flushTimer;

    function stop() {
      clearTimeout(timer);
      clearTimeout(flushTimer);
      // fetch 被中止后，流也可能已经处于错误状态。
      reader.cancel().catch(() => {});
    }
    function resetTimeout() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timedOut = true;
        stop();
      }, 60000);
    }
    function flush() {
      flushTimer = null;
      if (!signal.aborted) outputEl.innerHTML = renderMarkdown(rawText);
    }

    signal.addEventListener('abort', stop, { once: true });
    resetTimeout();
    try {
      let finished = false;
      while (!finished) {
        const { done, value } = await reader.read();
        if (signal.aborted || timedOut) break;
        buffer += done ? decoder.decode() + '\n' : decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') {
            finished = true;
            break;
          }
          let chunk;
          try {
            chunk = JSON.parse(payload);
          } catch {
            continue;
          }
          const choice = chunk?.choices?.[0];
          const delta = choice?.delta?.content ?? chunk?.response;
          if (typeof delta === 'string' && delta) {
            rawText += delta;
            resetTimeout();
            // 连续读取响应，只对重新渲染整段 Markdown 限频。
            if (!flushTimer) flushTimer = setTimeout(flush, CONFIG.STREAM_FLUSH_INTERVAL);
          }
          if (choice?.finish_reason === 'stop') finished = true;
        }
        if (done) break;
      }
      clearTimeout(flushTimer);
      flush();
      return timedOut;
    } finally {
      clearTimeout(timer);
      clearTimeout(flushTimer);
      signal.removeEventListener('abort', stop);
    }
  }

  async function findSources(question, pagefindMod, signal) {
    // 常见中文疑问词，去除后得到核心关键词
    var stopWords = ['怎么', '如何', '什么是', '哪个', '哪些', '哪里', '什么', '为什么',
      '怎么办', '怎么做', '咋', '咋样', '怎样', '怎么样', '有没有', '能否', '是否', '多少',
      '怎么查', '怎么找', '怎么去'];
    // 常见语气词/助词 — 完全去掉
    var particles = ['了', '的', '吗', '吧', '呢', '啊', '呀', '哦', '嘛', '哈'];
    // 同义词映射 — 将用户说的词替换为文档中实际使用的词
    var synonyms = {
      '挂科': '补考 重修',
      '挂科了': '补考 重修',
      '学费': '收费 缴费',
      '宿舍': '公寓',
      '寝室': '公寓',
      '毕业': '毕业 结业',
      '考研': '研究生 推免',
      '保研': '推免',
    };

    var keywords = question;
    for (var w = 0; w < stopWords.length; w++) {
      keywords = keywords.replace(stopWords[w], ' ');
    }
    // 去掉语气词/助词
    for (var p = 0; p < particles.length; p++) {
      keywords = keywords.replace(particles[p], ' ');
    }
    // 同义词替换（替换原词，不是追加 — Pagefind 要求所有词都匹配）
    for (var syn in synonyms) {
      if (keywords.indexOf(syn) !== -1) {
        keywords = keywords.replace(syn, synonyms[syn]);
      }
    }
    keywords = keywords.replace(/\s+/g, ' ').trim();
    // 如果关键词为空，保留原问题
    if (!keywords) keywords = question;

    // 补搜关键词和单个词时，跳过已经查过的词。
    const original = await pagefindMod.search(question, {});
    if (signal.aborted) return [];
    const results = original.results.slice(0, 5);
    const matches = [];
    if (keywords !== question) {
      const filtered = await pagefindMod.search(keywords, {});
      if (signal.aborted) return [];
      matches.push(...filtered.results.slice(0, 5));
    }
    if (results.length + matches.length < 4) {
      for (const term of new Set(keywords.split(/\s+/))) {
        if (term.length < 2 || term === question || term === keywords) continue;
        const extra = await pagefindMod.search(term, {});
        if (signal.aborted) return [];
        matches.push(...extra.results.slice(0, 4));
      }
    }

    // 最多并行取两组各 5 个摘要，关键词优先，再按 URL 去重。
    const hits = [...matches.slice(0, 5), ...results];
    const fragments = await Promise.allSettled(hits.map(async hit => hit.data()));
    const sources = new Map();
    for (const fragment of fragments) {
      if (fragment.status !== 'fulfilled' || !fragment.value) continue;
      const data = fragment.value;
      if (!sources.has(data.url)) sources.set(data.url, data);
      if (sources.size === 7) break;
    }
    return [...sources.values()];
  }

  // search.js 为每次搜索创建控制器。换词、清空或切换模式会同步取消上一次请求。
  async function handleSearch(question, pagefindMod, controller) {
    const { signal } = controller;
    const settings = Settings.get();
    const mode = settings.mode;
    const searchResultArea = document.getElementById('pagefind-search-list');
    if (signal.aborted || mode === 'off' || !searchResultArea) return;

    let container;
    try {
      const pagefindResults = await findSources(question, pagefindMod, signal);
      if (signal.aborted) return;
      if (!pagefindResults.length) {
        showAIResult(searchResultArea, '未找到相关文档，请换个关键词试试。', []);
        return;
      }

      // 只将本次检索到的文档传给 AI。
      var contextIntro = '以下为校园通检索到的文档摘录。若资料不足或条款冲突，请说明需要核实的内容。\n\n';
      const context = contextIntro + pagefindResults.map(function (r, i) {
        var title = r.meta.title || '无标题';
        var excerpt = (r.excerpt || '').replace(/<\/?mark>/gi, '');
        var content = (r.content || '').slice(0, 2000);
        return '【来源' + (i + 1) + '：《' + title + '》】\n' + (excerpt || content);
      }).join('\n\n---\n\n');

      container = createResultContainer(searchResultArea, question, pagefindResults);
      const aiOutput = container.querySelector('.ai-answer-content');
      const stopBtn = container.querySelector('#ai-stop-btn');
      const status = container.querySelector('.ai-answer-status-text');
      stopBtn.onclick = function () {
        controller.abort();
        status.textContent = '⏹ 已停止生成';
        status.style.animation = 'none';
        stopBtn.style.display = 'none';
      };

      if (mode === 'byok' && !settings.apiKey) {
        showAPIKeyPrompt(container);
        return;
      }
      const result = mode === 'free'
        ? await askFreeAI(question, context, signal)
        : await askBYOK(question, context, settings, signal);
      if (signal.aborted) return;
      if (result.type === 'error') {
        handleAIError(container, result, question);
        switchTab(container, 'pages');
        return;
      }

      const timedOut = await renderStream(result.body.getReader(), aiOutput, signal);
      if (signal.aborted) return;
      stopBtn.style.display = 'none';
      status.textContent = timedOut ? '⏱ AI 回答超时' : '✅ 回答完成';
      status.style.animation = 'none';
      showSources(container, pagefindResults);
      if (timedOut || !aiOutput.textContent.trim()) switchTab(container, 'pages');
    } catch (err) {
      if (signal.aborted) return;
      // 网络错误可能含上游请求详情，避免把凭据或问题记录到控制台。
      if (container) {
        handleAIError(container, { message: 'AI 回答出错，请稍后重试。' }, question);
        switchTab(container, 'pages');
      } else {
        showAIResult(searchResultArea, 'AI 回答出错，请稍后重试。', []);
      }
    }
  }

  // ==================== UI 工具函数 ====================

  function createResultContainer(parent, question, results = []) {
    // 创建标签页容器
    const container = document.createElement('li');
    container.className = 'md-search-result__item ai-result-container';

    container.innerHTML = `
      <div class="ai-tabs" role="group" aria-label="结果类型">
        <button type="button" class="ai-tab ai-tab--active" data-tab="ai" aria-pressed="true">
          AI 回答
        </button>
        <button type="button" class="ai-tab" data-tab="pages" aria-pressed="false">
          相关文档
        </button>
      </div>
      <div class="ai-tab-content ai-tab-content--ai">
        <div class="ai-answer-header">💬 ${escapeHtml(question)}</div>
        <div class="ai-answer-content"></div>
        <div class="ai-answer-status">
          <span class="ai-answer-status-text">⏳ AI 正在回答...</span>
          <button class="ai-btn ai-btn--stop" id="ai-stop-btn" title="停止生成">■ 停止</button>
        </div>
        <div class="ai-sources"></div>
      </div>
      <div class="ai-tab-content ai-tab-content--pages" style="display:none;">
        <div class="ai-pages-list"></div>
      </div>
    `;

    parent.appendChild(container);

    // 标签页切换
    const tabs = container.querySelectorAll('.ai-tab');
    tabs.forEach(tab => {
      tab.addEventListener('click', function () {
        tabs.forEach(t => {
          t.classList.toggle('ai-tab--active', t === this);
          t.setAttribute('aria-pressed', String(t === this));
        });
        const target = this.dataset.tab;
        container.querySelectorAll('.ai-tab-content').forEach(el => {
          el.style.display = el.classList.contains('ai-tab-content--' + target) ? '' : 'none';
        });
        // 切换到"相关文档"时填充内容
        if (target === 'pages') {
          fillPagesTab(container, results);
        }
      });
    });

    return container;
  }

  // ==================== 标签页切换（供自动降级调用） ====================
  function switchTab(container, tabName) {
    container.querySelector('.ai-tab[data-tab="' + tabName + '"]').click();
  }

  function fillPagesTab(container, results) {
    const list = container.querySelector('.ai-pages-list');
    if (!list || list.children.length > 0) return;

    list.innerHTML = results.map(r => {
      var title = r.meta.title || '无标题';
      var excerpt = (r.excerpt || '').replace(/<\/?mark>/gi, '');
      var contentSnippet = (r.content || '').slice(0, 150);
      var displayText = excerpt || contentSnippet || '暂无摘要';
      return '<a href="' + escapeHtml(r.url) + '" class="ai-page-item">' +
        '<div class="ai-page-title">' + escapeHtml(title) + '</div>' +
        '<div class="ai-page-excerpt">' + escapeHtml(displayText) + '</div>' +
        '</a>';
    }).join('');
  }

  function showSources(container, results) {
    const sourcesEl = container.querySelector('.ai-sources');
    if (!sourcesEl || results.length === 0) return;

    sourcesEl.innerHTML = `
      <div class="ai-sources-title">📚 信息来源</div>
      <div class="ai-sources-list">
        ${results.map(r => `
          <a href="${escapeHtml(r.url)}" class="ai-source-item" target="_blank">
            📄 ${escapeHtml(r.meta.title)}
          </a>
        `).join('')}
      </div>
    `;
  }

  function showAIResult(parent, text, sources) {
    const container = createResultContainer(parent, '');
    const content = container.querySelector('.ai-answer-content');
    const status = container.querySelector('.ai-answer-status');
    content.textContent = text;
    if (status) status.style.display = 'none';
    if (sources.length > 0) showSources(container, sources);
  }

  function handleAIError(container, result, question) {
    const status = container.querySelector('.ai-answer-status');
    const content = container.querySelector('.ai-answer-content');

    if (result.error === 'daily_limit_user' || result.error === 'daily_limit_global') {
      // 免费额度用完了 — 显示 BYOK 引导（DOM 构建，消息文本化，禁用内联事件）
      status.style.display = 'none';
      content.textContent = '';
      const card = document.createElement('div');
      card.className = 'ai-limit-card';
      const titleEl = document.createElement('div');
      titleEl.className = 'ai-limit-title';
      titleEl.textContent = '📢 今日免费 AI 问答已用完';
      const descEl = document.createElement('div');
      descEl.className = 'ai-limit-desc';
      descEl.textContent = result.message || '';
      const actions = document.createElement('div');
      actions.className = 'ai-limit-actions';
      const btnOpen = document.createElement('button');
      btnOpen.className = 'ai-btn ai-btn--primary';
      btnOpen.textContent = '🔑 配置自己的 API Key 继续使用';
      btnOpen.addEventListener('click', function () { window.__openAISettings(); });
      const btnOff = document.createElement('button');
      btnOff.className = 'ai-btn ai-btn--secondary';
      btnOff.textContent = '📖 关闭 AI，使用普通搜索';
      btnOff.addEventListener('click', function () { window.__turnOffAI(); });
      actions.appendChild(btnOpen);
      actions.appendChild(btnOff);
      card.appendChild(titleEl);
      card.appendChild(descEl);
      card.appendChild(actions);
      content.appendChild(card);
    } else if (result.error === 'ai_not_configured') {
      status.style.display = 'none';
      content.textContent = 'AI 功能暂未开放，请稍后再试。';
    } else {
      status.style.display = 'none';
      content.textContent = result.message || 'AI 回答出错，请稍后重试。';
      // 尝试 BYOK 兜底 — DOM 构建 + addEventListener，避免把用户输入拼进内联事件
      const retryWrap = document.createElement('div');
      retryWrap.style.marginTop = '1rem';
      const retryBtn = document.createElement('button');
      retryBtn.className = 'ai-btn ai-btn--primary';
      retryBtn.textContent = '🔑 切换到自己 Key 重试';
      retryBtn.addEventListener('click', function () {
        window.__retryWithBYOK(question);
      });
      retryWrap.appendChild(retryBtn);
      content.appendChild(retryWrap);
    }
  }

  function showAPIKeyPrompt(container) {
    const status = container.querySelector('.ai-answer-status');
    const content = container.querySelector('.ai-answer-content');
    if (status) status.hidden = true;
    content.textContent = '请先在设置中填写所选服务商的 API Key。';
    const button = document.createElement('button');
    button.className = 'ai-btn ai-btn--primary';
    button.textContent = '打开设置';
    button.addEventListener('click', () => window.__openAISettings('byok'));
    content.append(button);
  }

  // 只把受信任的静态模板交给 innerHTML。服务商名和 Key 分别写入 textContent 和 value。
  function createSettingsUI(preferred) {
    if (document.getElementById('ai-settings-panel')) return;
    const settings = Settings.get();
    const overlay = document.createElement('dialog');
    overlay.setAttribute('aria-labelledby', 'ai-settings-title');
    overlay.id = 'ai-settings-panel';
    overlay.className = 'ai-settings-overlay';
    overlay.innerHTML = `
      <form class="ai-settings-card" autocomplete="off">
        <button type="button" class="ai-settings-close" aria-label="关闭设置" data-cancel>✕</button>
        <div class="ai-settings-title" id="ai-settings-title">AI 问答设置</div>
        <div class="ai-settings-section">
          <div class="ai-settings-label" id="ai-mode-title">回答方式</div>
          <div class="ai-mode-options" role="radiogroup" aria-labelledby="ai-mode-title">
            <label class="ai-mode-option">
              <input type="radio" name="ai-mode" value="off">
              <span class="ai-mode-name">仅站内搜索</span>
              <span class="ai-mode-desc">使用本地索引，离线也能查</span>
            </label>
            <label class="ai-mode-option" id="ai-shared-option">
              <input type="radio" name="ai-mode" value="free">
              <span class="ai-mode-name">共享 AI</span>
              <span class="ai-mode-desc">使用站点的共享额度</span>
            </label>
            <label class="ai-mode-option">
              <input type="radio" name="ai-mode" value="byok">
              <span class="ai-mode-name">自带 API Key</span>
              <span class="ai-mode-desc">按所选服务商的标准计费</span>
            </label>
          </div>
        </div>
        <div class="ai-settings-section" id="ai-byok-config" hidden>
          <label class="ai-settings-label" for="ai-provider-select">选择服务商</label>
          <select id="ai-provider-select" class="ai-input"></select>
          <div class="ai-key-label">
            <label class="ai-settings-label" for="ai-api-key-input">API Key</label>
            <a target="_blank" rel="noopener noreferrer" id="ai-key-link"></a>
          </div>
          <input type="password" id="ai-api-key-input" class="ai-input" autocomplete="off"
            autocapitalize="none" spellcheck="false" maxlength="1024" placeholder="输入此服务商的 Key" aria-describedby="ai-settings-error">
          <div class="ai-settings-hint" id="ai-settings-error" role="alert" hidden></div>
          <label class="ai-remember">
            <input type="checkbox" id="ai-remember">
            在此设备记住 Key（明文存储）
          </label>
          <div class="ai-settings-hint">默认仅保留在当前标签页。公共设备请勿勾选。</div>
        </div>
        <div class="ai-settings-hint" id="ai-data-info"></div>
        <button type="button" id="ai-forget" hidden>清除已保存的 Key 并关闭 AI</button>
        <div class="ai-settings-actions">
          <button type="button" class="ai-btn ai-btn--secondary" data-cancel>取消</button>
          <button type="submit" class="ai-btn ai-btn--primary">保存设置</button>
        </div>
      </form>
    `;

    const get = selector => overlay.querySelector(selector);
    const provider = get('#ai-provider-select');
    const key = get('#ai-api-key-input');
    const remember = get('#ai-remember');
    const error = get('#ai-settings-error');
    const forget = get('#ai-forget');
    const radios = overlay.querySelectorAll('input[name="ai-mode"]');
    const selected = () => get('input[name="ai-mode"]:checked').value;
    get('#ai-shared-option').hidden = !CONFIG.WORKER_URL;
    get('input[value="free"]').disabled = !CONFIG.WORKER_URL;
    const initial = preferred === 'byok' ? 'byok' : settings.mode;
    get('input[value="' + initial + '"]').checked = true;
    for (const [id, item] of Object.entries(PROVIDERS)) provider.add(new Option(item.name, id));
    provider.value = settings.provider;
    key.value = settings.apiKey;
    remember.checked = settings.remember;
    forget.hidden = !settings.apiKey;
    if (settings.apiKey) forget.textContent = '清除已保存的 ' + PROVIDERS[settings.provider].name + ' Key 并关闭 AI';

    function update() {
      const mode = selected();
      const current = PROVIDERS[provider.value];
      for (const radio of radios) radio.parentElement.classList.toggle('ai-mode--selected', radio.checked);
      get('#ai-byok-config').hidden = mode !== 'byok';
      get('#ai-key-link').textContent = '前往 ' + current.name + ' 获取 ↗';
      get('#ai-key-link').href = current.docs;
      const target = mode === 'free' ? '本站的 Cloudflare AI 服务' : ' ' + current.name;
      get('#ai-data-info').textContent = mode === 'off'
        ? (CONFIG.WORKER_URL ? '本地检索不会向 AI 发送问题。' : '本站未开启共享 AI，站内搜索可正常使用。')
        : '输入时只查本站。提交后，问题和相关文档摘录会发送给' + target + '。请勿填写学号、密码等敏感信息。';
      get('[type="submit"]').textContent = mode === 'off' ? '保存设置' : '保存并开启';
      error.hidden = true;
      key.removeAttribute('aria-invalid');
    }
    update();
    provider.addEventListener('change', () => {
      // 绝不把上一家服务商的密钥带到下一家，即使用户又切回原来的选项。
      key.value = '';
      remember.checked = false;
      update();
    });
    key.addEventListener('input', () => { error.hidden = true; key.removeAttribute('aria-invalid'); });
    radios.forEach(radio => radio.addEventListener('change', update));
    overlay.querySelectorAll('[data-cancel]').forEach(button => button.addEventListener('click', () => overlay.close()));
    overlay.addEventListener('keydown', event => event.stopPropagation());
    overlay.addEventListener('click', event => { if (event.target === overlay) overlay.close(); });
    overlay.addEventListener('close', () => {
      key.value = '';
      overlay.remove();
    }, { once: true });
    function save(next, message) {
      const stored = Settings.save(next);
      if (next.mode !== 'off') lastNonOffMode = next.mode;
      overlay.close();
      refreshSearch();
      showToast(stored ? message : '浏览器限制了存储，设置只在本页生效。请检查浏览器的站点数据。');
    }
    forget.addEventListener('click', () => {
      save({ mode: 'off', provider: settings.provider, apiKey: '', remember: false }, '已清除 Key 并关闭 AI');
    });
    get('form').addEventListener('submit', event => {
      event.preventDefault();
      const mode = selected();
      const next = { ...settings, mode };
      if (mode === 'byok') {
        const apiKey = key.value.trim();
        if (!apiKey || /\s/.test(apiKey)) {
          error.textContent = '请填写 ' + PROVIDERS[provider.value].name + ' 的有效 Key，内容不能包含空格。';
          error.hidden = false;
          key.setAttribute('aria-invalid', 'true');
          key.focus({ preventScroll: true });
          key.scrollIntoView?.({ block: 'center', behavior: 'instant' });
          return;
        }
        Object.assign(next, { provider: provider.value, apiKey, remember: remember.checked });
      }
      save(next, mode === 'off' ? '已切换为本地搜索' : mode === 'free' ? '已开启共享 AI' : '已开启 ' + PROVIDERS[next.provider].name + ' 问答');
    });
    document.body.appendChild(overlay);
    window.UJNSelects?.(overlay);
  }

  window.__openAISettings = function (preferred) {
    createSettingsUI(preferred);
    const panel = document.getElementById('ai-settings-panel');
    if (!panel.open) panel.showModal();
  };

  window.__closeAISettings = function () {
    document.getElementById('ai-settings-panel')?.close();
  };

  window.__saveAISettings = function () {
    document.querySelector('#ai-settings-panel form')?.requestSubmit();
  };

  function refreshSearch() {
    const toggle = document.getElementById('ai-toggle-switch');
    if (toggle) toggle.checked = Settings.get().mode !== 'off';
    updateModeIndicator();
    // 切换模式时取消仍在执行的请求，保留输入并只查本地。
    document.getElementById('pagefind-search-input')?.dispatchEvent(new Event('input', { bubbles: true }));
  }

  window.__turnOffAI = function () {
    Settings.setMode('off');
    refreshSearch();
  };

  function submitQuestion(question) {
    const input = document.getElementById('pagefind-search-input');
    if (!input) return;
    input.value = question;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  window.__retryWithBYOK = function (question) {
    if (!Settings.get().apiKey) return window.__openAISettings('byok');
    Settings.setMode('byok');
    refreshSearch();
    submitQuestion(question);
  };

  // ==================== 模式指示器 ====================

  function updateModeIndicator() {
    const settings = Settings.get();
    const metaEl = document.getElementById('pagefind-search-meta');
    if (!metaEl) return;
    const ask = document.getElementById('ai-ask');
    if (ask) {
      ask.hidden = settings.mode === 'off';
      ask.disabled = !document.getElementById('pagefind-search-input').value.trim();
    }

    if (settings.mode === 'off') {
      metaEl.textContent = '本地搜索';
      metaEl.className = 'md-search-result__meta ai-mode-indicator ai-mode-off';
    } else if (settings.mode === 'free') {
      metaEl.textContent = '输入时只搜本站，提交后向共享 AI 提问';
      metaEl.className = 'md-search-result__meta ai-mode-indicator ai-mode-free';
    } else if (settings.mode === 'byok') {
      metaEl.textContent = '输入时只搜本站，提交后使用个人 Key 提问';
      metaEl.className = 'md-search-result__meta ai-mode-indicator ai-mode-byok';
    }
  }

  // ==================== Toast 提示 ====================

  function showToast(msg) {
    const existing = document.querySelector('.ai-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'ai-toast';
    toast.setAttribute('role', 'status');
    toast.textContent = msg;
    document.body.appendChild(toast);

    setTimeout(() => toast.classList.add('ai-toast--show'), 10);
    setTimeout(() => {
      toast.classList.remove('ai-toast--show');
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  }

  // ==================== 工具函数 ====================

  function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // ==================== 快捷提问 ====================
  var quickQuestionsList = [
    '怎么转专业？',
    '奖学金有哪些？',
    '辅修有什么要求？',
  ];

  function createQuickQuestions() {
    const quick = document.createElement('div');
    quick.id = 'ai-quick-questions';
    const title = document.createElement('span');
    title.textContent = '向 AI 提问';
    quick.appendChild(title);
    for (const question of quickQuestionsList) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = question;
      button.addEventListener('click', () => submitQuestion(question));
      quick.appendChild(button);
    }
    document.getElementById('pagefind-search-meta').after(quick);
    return quick;
  }

  // ==================== 接管 Pagefind 搜索 ====================

  function setupAISearch() {
    const input = document.getElementById('pagefind-search-input');
    const form = document.getElementById('pagefind-search-form');
    if (!input || !form) return;

    // 控制栏保持可见，推荐词和结果共享其下方的滚动空间。
    const searchOutput = document.querySelector('.md-search__output');
    if (searchOutput && !document.getElementById('ai-control-bar')) {
      const controlBar = document.createElement('div');
      controlBar.id = 'ai-control-bar';
      controlBar.className = 'ai-control-bar';
      controlBar.innerHTML = [
        '<div class="ai-control-left">',
        '  <label class="ai-toggle" id="ai-toggle-label">',
        '    <input type="checkbox" id="ai-toggle-switch"',
        '      ' + (Settings.get().mode !== 'off' ? 'checked' : '') + '>',
        '    <span class="ai-toggle-track"></span>',
        '    <span class="ai-toggle-label">AI 增强</span>',
        '  </label>',
        '</div>',
        '<div class="ai-control-right">',
        '  <button type="submit" form="pagefind-search-form" id="ai-ask" hidden>向 AI 提问</button>',
        '  <button type="button" aria-haspopup="dialog" class="ai-settings-btn" id="ai-settings-btn" title="AI 设置" aria-label="AI 设置">',
        '    <svg width="18" height="18" viewBox="0 0 24 24" fill="none"',
        '      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">',
        '      <path d="M3 7h3m6 0h9M3 17h9m6 0h3"></path>',
        '      <circle cx="9" cy="7" r="3"></circle><circle cx="15" cy="17" r="3"></circle>',
        '    </svg><span>设置</span>',
        '  </button>',
        '</div>'
      ].join('\n');
      // 插入到 .md-search__output 最前面（在 scrollwrap 之前）
      // 这样手机端全屏搜索时控制栏在搜索列表顶部，可见可点
      searchOutput.insertBefore(controlBar, searchOutput.firstChild);
    }

    const toggle = document.getElementById('ai-toggle-switch');
    if (!toggle) return;
    toggle.addEventListener('change', function () {
      const settings = Settings.get();
      if (settings.mode !== 'off') lastNonOffMode = settings.mode;
      if (toggle.checked && lastNonOffMode === 'byok' && !settings.apiKey) {
        toggle.checked = false;
        window.__openAISettings('byok');
        return;
      }
      Settings.setMode(toggle.checked ? lastNonOffMode : 'off');
      refreshSearch();
    });

    document.getElementById('ai-settings-btn').addEventListener('click', window.__openAISettings);
    const quick = createQuickQuestions();
    function updatePrompts() {
      quick.hidden = !toggle.checked || !!input.value.trim();
    }
    form.addEventListener('reset', () => queueMicrotask(() => {
      updateModeIndicator();
      updatePrompts();
    }));
    input.addEventListener('input', updatePrompts);
    updatePrompts();
    updateModeIndicator();
  }

  // 搜索面板在即时导航时保留，事件只绑定一次。
  window.UJNAI = {
    enabled: () => Settings.get().mode !== 'off',
    answer: handleSearch,
    updateModeIndicator,
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupAISearch);
  } else {
    setupAISearch();
  }

  // ==================== 调试入口（?ai-debug=1） ====================
  // AI 面板里的结果容器、停止按钮、模式选中态平时要「真的提问 / 点开设置」才会出现，
  // 无头验收取不到，于是有 4 处 !important 一直没法判断能不能去掉。
  // 带上 ?ai-debug=1 时暴露一个钩子：调用真实构造函数把 UI 造出来（不是另写一套假 DOM），
  // 这样测到的样式就是线上样式。设置面板本来就有 window.__openAISettings()，不必重复。
  if (/[?&]ai-debug=1(&|$)/.test(window.location.search)) {
    window.__ujnAiDebug = {
      sampleAnswer: function (question) {
        var list = document.getElementById('pagefind-search-list');
        if (!list) return null;
        createResultContainer(list, question || '调试：示例问题');
        return list.querySelector('.ai-result-container');
      },
      searchListId: 'pagefind-search-list',
    };
  }

})();
