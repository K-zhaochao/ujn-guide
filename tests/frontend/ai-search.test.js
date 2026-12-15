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

async function setup(mode = 'free') {
  vi.useFakeTimers();
  win = new JSDOM(template, { runScripts: 'outside-only', url: 'https://example.test/' }).window;
  Object.assign(win, { setTimeout, clearTimeout, TextDecoder });
  Object.defineProperty(win.document, 'currentScript', { value: { src: 'https://example.test/javascripts/search.js' } });
  win.localStorage.setItem('ujn_ai_config', JSON.stringify({ mode, provider: 'deepseek', apiKey: 'test' }));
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
    input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(listener).toHaveBeenCalledOnce();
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
