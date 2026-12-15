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
  const CONFIG = {
    // Cloudflare Worker 地址（部署后替换为实际地址）
    WORKER_URL: 'https://ujn-ai-worker.draven323.workers.dev',
    // 访问校验 Token（与 Worker 中的 ACCESS_TOKEN 保持一致）
    // 注意：浏览器端代码无法保密，此值不构成安全边界；请在部署时替换为你自己的 Worker Token
    ACCESS_TOKEN: 'REPLACE_WITH_YOUR_WORKER_ACCESS_TOKEN',
    // localStorage Key
    STORAGE_KEY: 'ujn_ai_config',
    // 流式文字刷新间隔（ms）
    STREAM_FLUSH_INTERVAL: 50,
  };

  let lastNonOffMode = 'free';

  // ==================== 配置持久化 ====================
  const Settings = {
    load() {
      try {
        const raw = localStorage.getItem(CONFIG.STORAGE_KEY);
        if (raw) return JSON.parse(raw);
      } catch (e) { /* ignore */ }
      return { mode: 'off', provider: 'deepseek', apiKey: '' };
    },

    save(settings) {
      localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(settings));
    },

    get() {
      return this.load();
    },

    setMode(mode) {
      const s = this.load();
      s.mode = mode;
      this.save(s);
    },

    setApiKey(key, provider) {
      const s = this.load();
      s.apiKey = key;
      s.provider = provider || 'deepseek';
      this.save(s);
    },

    clearApiKey() {
      const s = this.load();
      s.apiKey = '';
      this.save(s);
    },

    hasApiKey() {
      return !!this.load().apiKey;
    }
  };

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

  // ==================== Free AI（Level 1）：调 Worker ====================
  async function askFreeAI(question, context, signal) {
    const response = await fetch(CONFIG.WORKER_URL + '/api/chat', {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Access-Token': CONFIG.ACCESS_TOKEN,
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
    const provider = PROVIDERS[settings.provider] || PROVIDERS.deepseek;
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
      let msg = 'AI 请求失败';
      try {
        const data = await response.json();
        msg = data.error?.message || msg;
      } catch (e) { /* ignore */ }
      return { type: 'error', message: msg };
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
          let choice;
          try {
            choice = JSON.parse(payload).choices?.[0];
          } catch {
            continue;
          }
          if (choice?.delta?.content) {
            rawText += choice.delta.content;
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
      console.error('AI 搜索失败:', err);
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
      <div class="ai-tabs">
        <button class="ai-tab ai-tab--active" data-tab="ai">
          🧠 AI 回答
        </button>
        <button class="ai-tab" data-tab="pages">
          📖 相关文档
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
        tabs.forEach(t => t.classList.remove('ai-tab--active'));
        this.classList.add('ai-tab--active');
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
    if (status) status.style.display = 'none';
    content.innerHTML = `
      <div class="ai-limit-card">
        <div class="ai-limit-title">🔑 需要配置 API Key</div>
        <div class="ai-limit-desc">你选择了"自带 Key"模式，请先配置你的 API Key。</div>
        <div class="ai-limit-actions">
          <button class="ai-btn ai-btn--primary" onclick="window.__openAISettings()">
            ⚙️ 去配置
          </button>
        </div>
      </div>
    `;
  }

  // ==================== 设置面板 ====================

  function createSettingsUI() {
    // 检查是否已存在
    if (document.getElementById('ai-settings-panel')) return;

    const settings = Settings.get();

    const overlay = document.createElement('div');
    overlay.id = 'ai-settings-panel';
    overlay.className = 'ai-settings-overlay';
    overlay.innerHTML = `
      <div class="ai-settings-card">
        <button class="ai-settings-close" onclick="window.__closeAISettings()">✕</button>
        <div class="ai-settings-title">🤖 AI 问答设置</div>

        <div class="ai-settings-section">
          <label class="ai-settings-label">AI 后端选择</label>
          <div class="ai-mode-options">
            <label class="ai-mode-option ${settings.mode === 'free' || settings.mode === 'off' ? 'ai-mode--selected' : ''}">
              <input type="radio" name="ai-mode" value="free" ${settings.mode === 'free' || settings.mode === 'off' ? 'checked' : ''}>
              <span class="ai-mode-name">✨ 免费共享 AI</span>
              <span class="ai-mode-desc">每日 30 次，零配置使用</span>
            </label>
            <label class="ai-mode-option ${settings.mode === 'byok' ? 'ai-mode--selected' : ''}">
              <input type="radio" name="ai-mode" value="byok" ${settings.mode === 'byok' ? 'checked' : ''}>
              <span class="ai-mode-name">🔑 自带 Key</span>
              <span class="ai-mode-desc">使用自己的 API Key，不限次数</span>
            </label>
          </div>
        </div>

        <div class="ai-settings-section" id="ai-byok-config" style="${settings.mode === 'byok' ? '' : 'display:none'}">
          <label class="ai-settings-label">API Key 配置</label>
          <select id="ai-provider-select" class="ai-input">
            ${Object.entries(PROVIDERS).map(([key, p]) =>
              `<option value="${key}" ${settings.provider === key ? 'selected' : ''}>${p.name}</option>`
            ).join('')}
          </select>
          <input type="password" id="ai-api-key-input" class="ai-input"
            placeholder="粘贴你的 API Key"
            value="${escapeHtml(settings.apiKey || '')}"
            style="margin-top:0.5rem;">
          <div class="ai-settings-hint">
            没有 API Key？
            <a href="${PROVIDERS[settings.provider]?.docs || '#'}" target="_blank" id="ai-key-link">
              去 ${PROVIDERS[settings.provider]?.name || 'DeepSeek'} 获取 →
            </a>
          </div>
        </div>

        <div class="ai-settings-actions">
          <button class="ai-btn ai-btn--primary" onclick="window.__saveAISettings()">💾 保存设置</button>
          <button class="ai-btn ai-btn--secondary" onclick="window.__closeAISettings()">取消</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    // 模式切换联动
    overlay.querySelectorAll('input[name="ai-mode"]').forEach(radio => {
      radio.addEventListener('change', function () {
        overlay.querySelectorAll('.ai-mode-option').forEach(el => {
          el.classList.toggle('ai-mode--selected', el.querySelector('input').checked);
        });
        const byokConfig = overlay.querySelector('#ai-byok-config');
        byokConfig.style.display = this.value === 'byok' ? '' : 'none';
      });
    });

    // 供应商切换联动
    const providerSelect = overlay.querySelector('#ai-provider-select');
    if (providerSelect) {
      providerSelect.addEventListener('change', function () {
        const link = overlay.querySelector('#ai-key-link');
        const p = PROVIDERS[this.value];
        if (link && p) {
          link.textContent = `去 ${p.name} 获取 →`;
          link.href = p.docs;
        }
      });
    }
  }

  // ==================== 全局函数（供 HTML onclick 调用） ====================

  window.__openAISettings = function () {
    createSettingsUI();
    document.getElementById('ai-settings-panel').classList.add('ai-settings--open');
    // 弹窗打开期间禁用搜索输入框，防止 MkDocs 抢焦点
    var searchInput = document.getElementById('pagefind-search-input');
    if (searchInput) searchInput.disabled = true;
  };

  window.__closeAISettings = function () {
    const panel = document.getElementById('ai-settings-panel');
    if (panel) panel.classList.remove('ai-settings--open');
    // 恢复搜索输入框
    var searchInput = document.getElementById('pagefind-search-input');
    if (searchInput) searchInput.disabled = false;
  };

  window.__saveAISettings = function () {
    const panel = document.getElementById('ai-settings-panel');
    if (!panel) return;

    const mode = panel.querySelector('input[name="ai-mode"]:checked')?.value || 'free';
    const provider = panel.querySelector('#ai-provider-select')?.value || 'deepseek';
    // 只有在模式为 byok 时才保存 API Key；否则清空密钥（防止隐藏 input 残留旧值）
    const apiKey = mode === 'byok' ? (panel.querySelector('#ai-api-key-input')?.value || '') : '';

    Settings.save({ mode, provider, apiKey });
    window.__closeAISettings();

    refreshSearch();

    // 提示用户
    const modeNames = { off: '📖 本地搜索', free: '✨ 免费 AI', byok: '🔑 自带 Key' };
    showToast(`已切换为 ${modeNames[mode] || mode} 模式`);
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
    Settings.setMode('byok');
    refreshSearch();
    if (!Settings.hasApiKey()) {
      window.__openAISettings();
      return;
    }
    submitQuestion(question);
  };

  // ==================== 模式指示器 ====================

  function updateModeIndicator() {
    const settings = Settings.get();
    const metaEl = document.getElementById('pagefind-search-meta');
    if (!metaEl) return;

    if (settings.mode === 'off') {
      metaEl.textContent = '📖 本地搜索模式';
      metaEl.className = 'md-search-result__meta ai-mode-indicator ai-mode-off';
    } else if (settings.mode === 'free') {
      metaEl.textContent = '✨ 免费 AI 模式';
      metaEl.className = 'md-search-result__meta ai-mode-indicator ai-mode-free';
    } else if (settings.mode === 'byok') {
      metaEl.textContent = '🔑 自带 Key 模式';
      metaEl.className = 'md-search-result__meta ai-mode-indicator ai-mode-byok';
    }
  }

  // ==================== Toast 提示 ====================

  function showToast(msg) {
    const existing = document.querySelector('.ai-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'ai-toast';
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
    // 移除旧的快捷提问
    var oldQ = document.getElementById('ai-quick-questions');
    if (oldQ) oldQ.remove();

    var qDiv = document.createElement('div');
    qDiv.id = 'ai-quick-questions';
    qDiv.style.cssText = 'padding:0.4rem 0.8rem 0.2rem;display:none;';
    var qTitle = document.createElement('div');
    qTitle.style.cssText = 'font-size:0.62rem;font-weight:700;color:var(--md-default-fg-color);margin-bottom:0.35rem;text-transform:uppercase;letter-spacing:0.05em;';
    qTitle.textContent = '💡 试试这些问题';
    qDiv.appendChild(qTitle);
    var qRow = document.createElement('div');
    qRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:0.35rem;';
    quickQuestionsList.forEach(function (q) {
      var btn = document.createElement('button');
      btn.textContent = q;
      btn.style.cssText = 'font-size:0.68rem;padding:0.25rem 0.6rem;background:var(--md-accent-fg-color--transparent);border:1px solid var(--md-accent-fg-color--transparent);border-radius:6px;cursor:pointer;color:var(--md-accent-fg-color);font-weight:600;transition:all 0.15s;';
      btn.onmouseover = function () { btn.style.background = 'var(--md-accent-fg-color)'; btn.style.color = '#fff'; };
      btn.onmouseout = function () { btn.style.background = 'var(--md-accent-fg-color--transparent)'; btn.style.color = 'var(--md-accent-fg-color)'; };
      btn.onclick = function () { submitQuestion(q); };
      qRow.appendChild(btn);
    });
    qDiv.appendChild(qRow);
    var meta = document.getElementById('pagefind-search-meta');
    if (meta && meta.parentNode) {
      meta.parentNode.insertBefore(qDiv, meta.nextSibling);
    }
  }

  // ==================== 接管 Pagefind 搜索 ====================

  function setupAISearch() {
    const input = document.getElementById('pagefind-search-input');
    const form = document.getElementById('pagefind-search-form');
    if (!input || !form) return;

    // 注入控制栏到 .md-search__output 内部（滚动区域顶部）
    // 这样手机全屏搜索时自然可见，随搜索结果一起滚动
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
        '  <button class="ai-settings-btn" id="ai-settings-btn" title="AI 设置" aria-label="AI 设置">',
        '    <svg width="14" height="14" viewBox="0 0 24 24" fill="none"',
        '      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">',
        '      <circle cx="12" cy="12" r="3"></circle>',
        '      <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"></path>',
        '    </svg>',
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
      const mode = Settings.get().mode;
      if (mode !== 'off') lastNonOffMode = mode;
      Settings.setMode(toggle.checked ? lastNonOffMode : 'off');
      refreshSearch();
    });

    // ——— 设置按钮绑定（不用 onclick 属性，更可靠的移动端兼容） ———
    var settingsBtn = document.getElementById('ai-settings-btn');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        window.__openAISettings();
      });
      // 移动端 touch 兼容
      settingsBtn.addEventListener('touchend', function (e) {
        e.preventDefault();
        e.stopPropagation();
        window.__openAISettings();
      }, { passive: false });
    }

    // ——— 快捷提问 ———
    createQuickQuestions();

    // 搜索框聚焦/失焦时显示/隐藏快捷提问
    input.addEventListener('focus', function () {
      var qDiv = document.getElementById('ai-quick-questions');
      if (qDiv && !input.value.trim()) {
        qDiv.style.display = '';
      }
    });
    input.addEventListener('blur', function () {
      // 延迟隐藏，让点击按钮有机会触发
      setTimeout(function () {
        var qDiv = document.getElementById('ai-quick-questions');
        if (qDiv) qDiv.style.display = 'none';
      }, 200);
    });
    input.addEventListener('input', function () {
      var qDiv = document.getElementById('ai-quick-questions');
      if (qDiv) {
        qDiv.style.display = input.value.trim() ? 'none' : '';
      }
    });

    // 初始化模式指示
    updateModeIndicator();
  }

  // 搜索面板在即时导航时保留，事件只绑定一次。失焦只隐藏快捷问题。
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
