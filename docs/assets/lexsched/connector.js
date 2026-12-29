/* 此页只在同站课表的无同源权限沙箱中启用。没有表单提交、存储、通用请求代理或日志。
 * 通过一次性通道只回传排课字段，父页面拿不到账号、密码、会话或原始响应。 */
(() => {
  'use strict';
  if (self === top || !isSecureContext) return;
  const endpoint = 'https://api.lexsched.yanghx.fun/api/ujn/';
  const account = document.getElementById('account');
  const secret = document.getElementById('secret');
  const submit = document.getElementById('fetch');
  const error = document.getElementById('error');
  let channel, semester, controller;
  function clear() {
    account.value = '';
    secret.value = '';
  }
  function close() {
    clear();
    controller?.abort();
    channel?.close();
    channel = null;
  }
  function applyColors(colors) {
    for (const name of ['ink', 'bg', 'brand', 'onBrand', 'line', 'radius', 'mode']) {
      if (typeof colors?.[name] === 'string') document.body.style.setProperty('--' + name, colors[name]);
    }
  }
  window.addEventListener('pagehide', close);
  window.addEventListener('message', event => {
    if (event.source !== parent || event.origin !== new URL(location.href).origin || channel || !event.ports[0]) return;
    const { xnm, xqm, colors } = event.data || {};
    if (!/^20\d\d$/.test(xnm) || !['3', '12'].includes(xqm)) return;
    semester = new URLSearchParams({ xnm, xqm });
    channel = event.ports[0];
    channel.onmessage = message => {
      if (message.data === 'cancel') close();
      else applyColors(message.data?.colors);
    };
    applyColors(colors);
    document.body.hidden = false;
    const measure = () => channel?.postMessage({ height: document.body.offsetHeight });
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(document.body);
    measure();
    account.focus({ preventScroll: true });
  });

  // 不转发重定向、缓存、Cookie、页面地址和服务端错误正文。
  async function request(path, options) {
    const response = await fetch(endpoint + path, {
      ...options, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      redirect: 'error', signal: controller.signal,
    });
    if (response.status === 401) return { success: false };
    if (!response.ok || Number(response.headers.get('content-length')) > 2097152) throw new Error();
    const payload = await response.text();
    if (payload.length > 2097152) throw new Error();
    return JSON.parse(payload);
  }
  async function submitImport() {
    if (!channel || controller) return;
    if (!account.value.trim()) { account.focus(); error.textContent = '请填写学号。'; return; }
    if (!secret.value) { secret.focus(); error.textContent = '请填写教务系统密码。'; return; }
    controller = new AbortController();
    const timer = setTimeout(() => controller?.abort(), 30000);
    error.textContent = '';
    submit.disabled = account.disabled = secret.disabled = true;
    submit.textContent = '正在连接 LexSched…';
    try {
      const login = request('login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: account.value.trim(), password: secret.value }),
      });
      clear();
      const auth = await login;
      if (!channel || controller.signal.aborted) return;
      if (auth?.success !== true || typeof auth.session !== 'string' || !/^[\w.~-]{1,512}$/.test(auth.session)) {
        error.textContent = '登录未成功，请检查教务账号，或改用本地文件。';
        return;
      }
      submit.textContent = '正在读取所选学期课表…';
      const result = await request('schedule?' + semester, { headers: { 'X-Session': auth.session } });
      if (!channel || controller.signal.aborted) return;
      if (result?.success !== true) {
        error.textContent = '未能读取课表，请核对学期并重新登录。';
        return;
      }
      if (!result.courses?.length) {
        error.textContent = '这个学期没有返回课程，请核对所选学期。';
        return;
      }
      if (!Array.isArray(result.courses) || result.courses.length > 500) throw new Error();
      const courses = result.courses.map(({ name, teacher, position, day, startSection, endSection, weeks }) => {
        if (typeof name !== 'string' || (teacher != null && typeof teacher !== 'string') ||
            (position != null && typeof position !== 'string') ||
            ![day, startSection, endSection].every(Number.isInteger) ||
            !Array.isArray(weeks) || weeks.length > 52 || !weeks.every(Number.isInteger)) throw new Error();
        return { name, teacher, position, day, startSection, endSection, weeks };
      });
      channel.postMessage({ courses });
    } catch {
      if (channel) error.textContent = controller.signal.aborted
        ? '连接超时，请稍后重试或改用本地文件。'
        : 'LexSched 暂时不可用或响应异常。可切换到文件导入，已有课表未改动。';
    } finally {
      clearTimeout(timer);
      clear();
      controller = null;
      submit.disabled = account.disabled = secret.disabled = false;
      submit.textContent = '登录 LexSched 并读取课表';
    }
  }
  submit.addEventListener('click', submitImport);
  document.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target !== submit && !event.isComposing) submitImport();
    if (event.key === 'Escape') channel?.postMessage({ close: true });
  });
})();
