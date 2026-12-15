(function () {
  'use strict';
  function init() {
    var host = document.getElementById('ujn-changelog');
    if (!host || host.dataset.paginationReady) return;
    var nav = host.querySelector('[data-change-pagination]');
    if (!nav) return;
    host.dataset.paginationReady = '1';
    var all = Array.from(host.querySelectorAll('[data-change-item]'));
    var updates = all.filter(item => !item.hasAttribute('data-maintenance'));
    var items = updates.length ? updates : all;
    var size = Number(host.dataset.pageSize) || 10, count;
    if (items.length !== all.length) {
      var filter = document.createElement('div');
      filter.className = 'ujn-change-filter';
      filter.setAttribute('role', 'group');
      filter.setAttribute('aria-label', '更新记录范围');
      var views = [updates, all];
      views.forEach(function (view, i) {
        var button = document.createElement('button');
        button.type = 'button';
        button.textContent = (i ? '全部记录' : '内容与功能') + ' · ' + view.length;
        button.setAttribute('aria-pressed', String(!i));
        button.addEventListener('click', function () {
          if (items === view) return;
          items = view;
          page = 1;
          for (var entry of filter.children) entry.setAttribute('aria-pressed', String(entry === button));
          paint();
        });
        filter.append(button);
      });
      host.prepend(filter);
    }
    var page = 1;
    var previous = document.createElement('button'), next = document.createElement('button');
    var jump = document.createElement('button'), input = document.createElement('input');
    var label = document.createElement('label'), summary = document.createElement('span');
    var error = document.createElement('span');
    previous.type = next.type = jump.type = 'button';
    previous.textContent = '上一页'; next.textContent = '下一页'; jump.textContent = '跳转';
    input.type = 'text'; input.inputMode = 'numeric'; input.pattern = '[0-9]+';
    input.id = 'ujn-changelog-page'; input.autocomplete = 'off';
    input.setAttribute('aria-label', '跳转更新页');
    input.setAttribute('aria-describedby', 'ujn-changelog-page-summary ujn-changelog-page-error');
    label.className = 'ujn-pagination__jump'; label.htmlFor = input.id;
    label.append('第 ', input, ' 页');
    summary.id = 'ujn-changelog-page-summary'; summary.setAttribute('role', 'status'); summary.setAttribute('aria-live', 'polite');
    error.id = 'ujn-changelog-page-error'; error.className = 'ujn-pagination__error';
    error.setAttribute('role', 'alert'); error.hidden = true;
    nav.replaceChildren(previous, label, jump, next, summary, error);
    function clearError() { input.removeAttribute('aria-invalid'); error.hidden = true; error.textContent = ''; }
    function paint() {
      count = Math.ceil(items.length / size);
      nav.hidden = count <= 1;
      const visible = new Set(items.slice((page - 1) * size, page * size));
      all.forEach(function (item) { item.hidden = !visible.has(item); });
      previous.disabled = page === 1; next.disabled = page === count; input.value = String(page);
      summary.textContent = '共 ' + items.length + ' 条 · ' + page + ' / ' + count + ' 页';
      clearError();
    }
    function change(value) {
      page = value; paint();
      if (host.scrollIntoView) host.scrollIntoView({ block: 'start' });
    }
    function submit() {
      var text = input.value.trim(), value = Number(text);
      if (!/^[0-9]+$/.test(text) || !Number.isSafeInteger(value) || value < 1 || value > count) {
        input.setAttribute('aria-invalid', 'true'); error.hidden = false;
        error.textContent = '请输入 1～' + count + ' 之间的整数页码。';
        return;
      }
      change(value);
    }
    previous.addEventListener('click', function () { if (page > 1) change(page - 1); });
    next.addEventListener('click', function () { if (page < count) change(page + 1); });
    jump.addEventListener('click', submit);
    input.addEventListener('change', submit);
    input.addEventListener('input', clearError);
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); submit(); }
    });
    paint();
  }
  if (typeof document$ !== 'undefined' && document$.subscribe) document$.subscribe(init);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
