/* Progressive directory search. All original rows remain readable without JavaScript. */
(function () {
  'use strict';
  // A phone query can combine independent terms in any order. Keep adjacent
  // numbers separate, so the end of one line never matches the start of another.
  function normalize(value) {
    return value.normalize('NFKC').toLowerCase()
      .replace(/(\d)[\s–—-]+(?=\d)/g, '$1').replace(/校医院/g, '医院')
      .replace(/保卫处/g, '保卫部').replace(/学工处/g, '学生工作部')
      .replace(/后勤处/g, '后勤管理处').replace(/招生办(?!公室)/g, '招生办公室')
      .replace(/宿管|宿舍管理|寝室管理/g, '公寓管理').replace(/一卡通/g, '校园卡')
      .replace(/(?:校园网|网络)(?:故障|报修)|断网/g, '网络运维')
      .replace(/(?:宿舍|后勤)?报修/g, '维修').replace(/心理咨询/g, '心理指导');
  }
  function terms(value) {
    return normalize(value).trim().split(/\s+/).filter(Boolean);
  }
  function addCopy(tel) {
    const copy = document.createElement('button');
    copy.className = 'ujn-copy-phone';
    copy.textContent = '复制';
    copy.type = 'button';
    copy.setAttribute('aria-label', '复制 ' + tel.textContent);
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(tel.textContent);
        copy.textContent = '已复制';
      } catch {
        window.getSelection()?.selectAllChildren(tel);
        copy.textContent = '请手动复制';
      }
      copy.setAttribute('aria-label', copy.textContent + ' ' + tel.textContent);
      setTimeout(() => {
        copy.textContent = '复制';
        copy.setAttribute('aria-label', '复制 ' + tel.textContent);
      }, 2400);
    });
    tel.after(copy);
  }
  function dialLinks(root) {
    root.querySelectorAll('td, .ujn-finder__number').forEach(function (cell) {
      var walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      var nodes = [];
      while (walker.nextNode()) {
        if (!walker.currentNode.parentElement.closest('a, code, script, .ujn-unverified')) nodes.push(walker.currentNode);
      }
      nodes.forEach(function (node) {
        var text = node.textContent;
        // Only explicit full landlines/mobile numbers. Preserve prefixes, notes and <br>.
        var matches = Array.from(text.matchAll(/(?<!\d)(?:0531[-－ ]\d+|0\d{2,3}[-－ ]\d{7,8}|1[3-9]\d{9})(?!\d)/g));
        if (!matches.length) return;
        var fragment = document.createDocumentFragment();
        var end = 0;
        matches.forEach(function (match) {
          fragment.appendChild(document.createTextNode(text.slice(end, match.index)));
          var digits = match[0].replace(/[-－ ]/g, '');
          if (digits.startsWith('0531') && digits.length !== 12) {
            var warning = document.createElement('span');
            warning.className = 'ujn-unverified';
            warning.textContent = match[0] + '（号码位数异常，请核实）';
            fragment.appendChild(warning);
          } else {
            var a = document.createElement('a');
            a.href = 'tel:' + digits;
            a.textContent = match[0];
            a.setAttribute('aria-label', '拨打 ' + match[0]);
            fragment.appendChild(a);
            addCopy(a);
          }
          end = match.index + match[0].length;
        });
        fragment.appendChild(document.createTextNode(text.slice(end)));
        node.replaceWith(fragment);
      });
    });
  }
  function init(root) {
    if (!root || root.dataset.directoryReady || !root.querySelector('tbody tr')) return null;
    root.dataset.directoryReady = 'true';
    var phone = root.dataset.pageSection === 'phone-book';
    var groups = Array.from(root.querySelectorAll('table')).map(function (table) {
      var block = table.closest('details') || table.closest('.md-typeset__scrollwrap') || table;
      var previous = block.previousElementSibling;
      while (previous && previous.tagName !== 'H2') previous = previous.previousElementSibling;
      var rows = Array.from(table.querySelectorAll('tbody tr'));
      var name = previous ? previous.textContent : '';
      var index = rows.map(function (row) {
        var cells = Array.from(row.cells, cell => Array.from(cell.childNodes, node => node.textContent).join('|'));
        return normalize([name, ...cells].join('|'));
      });
      return { table, block, heading: previous, rows, index, open: block.tagName === 'DETAILS' ? block.open : null };
    });
    if (phone) dialLinks(root);
    var form = document.createElement('form');
    form.className = 'ujn-directory-search';
    form.setAttribute('role', 'search');
    form.setAttribute('aria-label', '筛选本页信息');
    var label = document.createElement('label');
    label.htmlFor = 'ujn-directory-query';
    label.textContent = phone ? '快速找电话' : '快速找同乡';
    var controls = document.createElement('div');
    controls.className = 'ujn-directory-search__controls';
    var input = document.createElement('input');
    input.type = 'search'; input.id = label.htmlFor; input.autocomplete = 'off';
    input.placeholder = phone ? '搜部门、业务或号码' : '搜省份或群信息';
    input.setAttribute('aria-describedby', 'ujn-directory-status');
    var reset = document.createElement('button');
    reset.type = 'button'; reset.textContent = '清除';
    var status = document.createElement('span');
    status.id = 'ujn-directory-status'; status.className = 'ujn-directory-search__status';
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    controls.append(input, reset); form.append(label, controls, status);
    var title = root.querySelector('h1');
    // Keep a static parent-page return action above progressive search controls.
    var returnRow = title && title.nextElementSibling;
    var anchor = returnRow && returnRow.querySelector('a.ujn-parent-return') ? returnRow : title;
    if (anchor) anchor.insertAdjacentElement('afterend', form); else root.prepend(form);
    var searching = false;
    function filter() {
      var value = phone ? input.value : input.value.replace(/(自治区|特别行政区|省|市)(?=\s|$)/g, '');
      var words = terms(value);
      var query = words.length > 0;
      if (query && !searching) groups.forEach(function (g) { if (g.open !== null) g.open = g.block.open; });
      var count = 0;
      groups.forEach(function (g) {
        var found = 0;
        g.rows.forEach(function (row, i) {
          var matches = words.every(word => g.index[i].includes(word));
          row.hidden = !matches;
          if (matches) found++;
        });
        g.block.hidden = found === 0;
        if (g.heading) g.heading.hidden = found === 0;
        if (g.open !== null) {
          g.block.open = query ? found > 0 : g.open;
          var summary = g.block.querySelector('summary');
          if (phone && summary) summary.textContent = (query ? '匹配 ' : '共 ') + found + ' 条联系方式';
        }
        count += found;
      });
      searching = query;
      // Keep the input stationary while typing. The mobile table of contents
      // should only jump to sections still visible under the active filter.
      var contents = root.querySelector('.ujn-mobile-toc');
      if (phone && contents) {
        var sections = 0;
        contents.querySelectorAll('a[href*="#"]').forEach(function (a) {
          var target = document.getElementById(a.hash.slice(1));
          a.parentElement.hidden = Boolean(target?.hidden);
          if (!a.parentElement.hidden) sections++;
        });
        contents.querySelector('summary').textContent = (query ? '匹配分组' : '本页目录') + ' · ' + sections + ' 节';
      }
      status.textContent = query ? (count ? '找到 ' + count + ' 条，匹配内容已展开。' : '没有匹配结果，试试其他关键词。') : '共 ' + count + ' 条信息' + (phone ? ' · 点击号码拨号' : ' · 点击链接加入群聊');
      return count;
    }
    input.addEventListener('input', filter);
    reset.addEventListener('click', function () { input.value = ''; filter(); input.focus(); });
    form.addEventListener('submit', function (event) { event.preventDefault(); filter(); });
    filter();
    openSection();
    return { filter: filter, input: input, groups: groups };
  }
  // A deep link from search should expose the contacts under its heading.
  function openSection() {
    if (!location.hash) return;
    var heading = document.getElementById(location.hash.slice(1));
    if (!heading?.matches('.ujn-page--directory h2')) return;
    if (heading.hidden) {
      var input = document.getElementById('ujn-directory-query');
      if (input) { input.value = ''; input.dispatchEvent(new Event('input')); }
    }
    var details = heading.nextElementSibling;
    if (details?.tagName === 'DETAILS') details.open = true;
  }
  window.addEventListener('hashchange', openSection);
  window.addEventListener('ujn-fragment', openSection);
  function sync() {
    document.querySelectorAll('.md-typeset__scrollwrap').forEach(function (wrap, i) {
      wrap.tabIndex = 0;
      wrap.setAttribute('role', 'region');
      var title = wrap.querySelector('caption, th')?.textContent.trim().slice(0, 30);
      wrap.setAttribute('aria-label', '表 ' + (i + 1) + (title ? ' ' + title : '') + '（宽表可横向滚动）');
    });
    return init(document.querySelector('.ujn-page--directory'));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync);
  else sync();
  if (typeof document$ !== 'undefined' && document$.subscribe) document$.subscribe(sync);
  window.UJNDirectory = { init: init, sync: sync, dialLinks: dialLinks, normalize, terms };
})();
