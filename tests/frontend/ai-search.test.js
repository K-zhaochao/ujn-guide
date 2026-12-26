import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const read = path => readFileSync(require.resolve(path), 'utf8');
const template = read('../../overrides/partials/search.html');
const search = read('../../docs/javascripts/search.js');
const assistant = read('../../docs/javascripts/ai-assistant.js');
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
let win, input;
const select = selector => win.document.querySelector(selector);

async function setup(mode = 'free', options = {}) {
  vi.useFakeTimers();
  win = new JSDOM('<input type="checkbox" id="__search" checked>' + template, {
    runScripts: 'outside-only', url: 'https://example.test/',
  }).window;
  Object.assign(win, { setTimeout, clearTimeout, TextDecoder });
  const dataset = options.config ?? { aiWorker: 'https://assistant.example.test/', aiPublicId: 'test-app' };
  Object.defineProperty(win.document, 'currentScript', { value: { src: 'https://example.test/javascripts/search.js', dataset } });
  win.localStorage.setItem('ujn_ai_config', JSON.stringify({ mode, provider: 'deepseek', apiKey: 'test', ...options.saved }));
  win.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  win.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new win.Event('close')); };
  win.__pagefindReady = true;
  win.__pagefindMod = {
    search: vi.fn(async query => ({
      results: [{ data: async () => ({ url: '/guide/', meta: { title: query }, content: '校园指南' }) }],
    })),
  };
  // 模拟尚未返回的请求。取消后像真实 fetch 一样抛出 AbortError。
  win.fetch = vi.fn((url, { signal }) => new Promise((resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  const ready = new Promise(resolve => win.document.addEventListener('DOMContentLoaded', resolve, { once: true }));
  win.eval(search);
  win.eval(assistant);
  await ready;
  input = select('#pagefind-search-input');
}

function type(value) {
  input.focus();
  input.value = value;
  input.dispatchEvent(new win.Event('input', { bubbles: true }));
}

function enter(isComposing = false) {
  input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing }));
}

afterEach(() => {
  win.close();
  vi.useRealTimers();
});

describe('AI 与本地搜索共用面板', () => {
  it.each([
    {}, { aiWorker: 'https://assistant.example.test', aiPublicId: 'REPLACE_WITH_YOUR_ACCESS_TOKEN' },
    { aiWorker: 'http://example.test/', aiPublicId: 'not-secure' },
  ])('站点未配置共享问答时保留本地搜索，开启 AI 先要求选择服务 %o', async config => {
    await setup('free', { config, saved: { apiKey: '' } });
    type('校历');
    enter();
    await tick(500);
    expect(select('#ai-ask').hidden).toBe(true);
    expect(win.fetch).not.toHaveBeenCalled();
    select('#ai-toggle-switch').click();
    expect(select('#ai-settings-panel').open).toBe(true);
    expect(select('#ai-shared-option').hidden).toBe(true);
    expect(select('#ai-remember').checked).toBe(false);
    expect(select('#ai-byok-config').hidden).toBe(false);
    win.__saveAISettings();
    expect(select('#ai-settings-error').hidden).toBe(false);
    expect(win.UJNAI.enabled()).toBe(false);
    expect(win.fetch).not.toHaveBeenCalled();
  });

  it('自带 Key 只在当前标签页保存，切换服务商时清空，确认后只发给选中的服务商', async () => {
    await setup('byok');
    win.__openAISettings();
    expect(select('#ai-api-key-input').value).toBe('test');
    expect(select('#ai-remember').checked).toBe(true);
    const provider = select('#ai-provider-select');
    provider.value = 'openai';
    provider.dispatchEvent(new win.Event('change'));
    expect(select('#ai-remember').checked).toBe(false);
    expect(select('#ai-api-key-input').value).toBe('');
    expect(select('#ai-key-link').hostname).toBe('platform.openai.com');
    win.__saveAISettings();
    expect(select('#ai-settings-error').textContent).toContain('OpenAI');
    select('#ai-api-key-input').value = '  example-tab-key  ';
    win.__saveAISettings();
    expect(win.localStorage.getItem('ujn_ai_config')).toBeNull();
    expect(JSON.parse(win.sessionStorage.getItem('ujn_ai_config')).apiKey).toBe('example-tab-key');
    expect(win.fetch).not.toHaveBeenCalled();
    type('上课时间');
    enter();
    await tick();
    const [url, init] = win.fetch.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer example-tab-key');
    expect(init.referrerPolicy).toBe('no-referrer');
    expect(init.redirect).toBe('error');
    expect(init.body).not.toContain('example-tab-key');
    win.__openAISettings();
    select('#ai-forget').click();
    expect(win.sessionStorage.getItem('ujn_ai_config')).toBeNull();
    expect(JSON.parse(win.localStorage.getItem('ujn_ai_config')).apiKey).toBe('');
    expect(init.signal.aborted).toBe(true);
    expect(win.UJNAI.enabled()).toBe(false);
  });

  it('仅在主动选择后将 Key 留在设备，服务商返回的敏感提示不展示', async () => {
    await setup('off', { config: {}, saved: { apiKey: '' } });
    select('#ai-toggle-switch').click();
    select('#ai-api-key-input').value = 'example-device-key';
    select('#ai-remember').click();
    win.__saveAISettings();
    expect(win.sessionStorage.getItem('ujn_ai_config')).toBeNull();
    expect(JSON.parse(win.localStorage.getItem('ujn_ai_config')).apiKey).toBe('example-device-key');
    win.fetch.mockResolvedValueOnce(new Response('{"error":{"message":"wrong example-device-key"}}', { status: 401 }));
    type('宿舍');
    enter();
    await tick();
    expect(select('.ai-answer-content').textContent).not.toContain('example-device-key');
    expect(select('.ai-answer-content').textContent).toContain('未接受');
    win.localStorage.removeItem('ujn_ai_config');
    win.dispatchEvent(new win.StorageEvent('storage', { key: 'ujn_ai_config' }));
    expect(select('#ai-toggle-switch').checked).toBe(false);
  });

  it('兼容 Workers AI 的 response 事件，使用构建参数配置的共享服务', async () => {
    await setup();
    win.fetch.mockResolvedValueOnce(new Response('data: {"response":"济大"}\n\ndata: {"response":"校历"}\n\ndata: [DONE]\n'));
    type('校历');
    enter();
    await tick();
    const [url, init] = win.fetch.mock.calls[0];
    expect(url).toBe('https://assistant.example.test/api/chat');
    expect(init.headers['X-Access-Token']).toBe('test-app');
    expect(init.headers.Authorization).toBeUndefined();
    expect(select('.ai-answer-content').textContent).toContain('济大校历');
  });

  it('明确开启后可用提问按钮提交，清空和切换模式不会发送问题', async () => {
    await setup('off');
    const ask = select('#ai-ask');
    expect(ask.hidden).toBe(true);
    expect(select('#ai-quick-questions').hidden).toBe(true);
    type('校历');
    select('#ai-toggle-switch').click();
    await tick(300);
    expect(win.fetch).not.toHaveBeenCalled();
    expect(ask.hidden).toBe(false);
    expect(ask.disabled).toBe(false);
    ask.click();
    await tick();
    expect(win.fetch).toHaveBeenCalledTimes(1);
    input.form.reset();
    await tick();
    expect(ask.disabled).toBe(true);
    expect(select('#ai-quick-questions').hidden).toBe(false);
    select('#ai-toggle-switch').click();
    expect(ask.hidden).toBe(true);
    expect(win.fetch).toHaveBeenCalledTimes(1);
  });

  it('面板内按 Tab 或操作开关不会触发主题的全局键盘处理器', async () => {
    await setup();
    const listener = vi.fn();
    win.addEventListener('keydown', listener);
    for (const [target, key] of [[input, 'Tab'], [select('#ai-toggle-switch'), ' ']]) {
      expect(target.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))).toBe(true);
    }
    expect(listener).not.toHaveBeenCalled();
    expect(select('#__search').checked).toBe(true);
    input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(select('#__search').checked).toBe(false);
    expect(select('.md-search').inert).toBe(true);
    expect(listener).not.toHaveBeenCalled();
  });

  it('输入法确认候选词和失焦都不会发送问题', async () => {
    await setup();
    type('转专业');
    enter(true);
    input.blur();
    await tick(500);
    expect(win.fetch).not.toHaveBeenCalled();
  });

  it.each(['Enter', 'submit'])('%s 只发送一次，待执行的本地搜索不能覆盖回答', async event => {
    await setup();
    type('校历');
    if (event === 'Enter') enter();
    else input.form.requestSubmit();
    await tick(500);
    expect(win.fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(win.fetch.mock.calls[0][1].body).question).toBe('校历');
    expect(select('.ai-result-container').textContent).toContain('校历');
  });

  it('快捷问题可以直接提交', async () => {
    await setup();
    input.focus();
    const button = select('#ai-quick-questions button');
    button.click();
    await tick(500);
    expect(win.fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(win.fetch.mock.calls[0][1].body).question).toBe(button.textContent);
  });

  it('在检索完成前改词，旧问题不再发往 AI', async () => {
    await setup();
    const delayed = Promise.withResolvers();
    win.__pagefindMod.search.mockReturnValueOnce(delayed.promise);
    type('快递');
    enter();
    await tick();
    expect(win.__pagefindMod.search).toHaveBeenCalled();
    type('食堂');
    delayed.resolve({ results: [{ data: async () => ({ url: '/old/', meta: { title: '快递' } }) }] });
    await tick(500);
    expect(win.fetch).not.toHaveBeenCalled();
    expect(select('#pagefind-search-list').textContent).not.toContain('快递');
  });

  it.each(['free', 'byok'])('%s 模式下停止生成会中断请求并保留停止状态', async mode => {
    await setup(mode);
    type('奖学金');
    enter();
    await tick();
    const [url, { signal }] = win.fetch.mock.calls[0];
    expect(url).toContain(mode === 'byok' ? '/chat/completions' : '/api/chat');
    expect(signal.aborted).toBe(false);
    select('#ai-stop-btn').click();
    await tick();
    expect(signal.aborted).toBe(true);
    expect(select('.ai-answer-status-text').textContent).toContain('停止');
  });

  it.each(['切换模式', '清空', '重新输入'])('%s 取消请求并移除旧面板', async action => {
    await setup();
    type('校历');
    enter();
    await tick();
    const { signal } = win.fetch.mock.calls[0][1];
    if (action === '切换模式') select('#ai-toggle-switch').click();
    if (action === '清空') input.form.reset();
    if (action === '重新输入') type('食堂');
    await tick(500);
    expect(signal.aborted).toBe(true);
    expect(select('.ai-result-container')).toBeNull();
    expect(win.fetch).toHaveBeenCalledTimes(1);
  });

  it('流式回答正常结束后保留正文和相关文档', async () => {
    await setup();
    const chunk = 'data: {"choices":[{"delta":{"content":"请参阅校历"}}]}\n\ndata: [DONE]\n\n';
    win.fetch.mockResolvedValueOnce(new Response(chunk));
    type('校历');
    enter();
    await tick(500);
    expect(select('.ai-answer-content').textContent).toContain('请参阅校历');
    expect(select('.ai-answer-status-text').textContent).toContain('完成');
    expect(select('.ai-tab[aria-pressed="true"]').dataset.tab).toBe('ai');
    select('.ai-tab[data-tab="pages"]').click();
    expect(select('.ai-tab[aria-pressed="true"]').dataset.tab).toBe('pages');
    expect(select('.ai-tab[data-tab="ai"]').getAttribute('aria-pressed')).toBe('false');
    expect(select('.ai-page-item').textContent).toContain('校历');
  });

  it('停止后迟到的流式内容和超时回调均不能更新回答', async () => {
    await setup();
    const delayed = Promise.withResolvers();
    const reader = { read: vi.fn(() => delayed.promise), cancel: vi.fn(async () => {}) };
    win.fetch.mockResolvedValueOnce({ ok: true, body: { getReader: () => reader } });
    type('食堂');
    enter();
    await tick();
    expect(reader.read).toHaveBeenCalled();
    select('#ai-stop-btn').click();
    const chunk = 'data: {"choices":[{"delta":{"content":"迟到的答案"}}]}\n\ndata: [DONE]\n\n';
    delayed.resolve({ done: false, value: new TextEncoder().encode(chunk) });
    await tick(61000);
    expect(select('.ai-answer-status-text').textContent).toContain('停止');
    expect(select('.ai-answer-content').textContent).not.toContain('迟到的答案');
  });
});
