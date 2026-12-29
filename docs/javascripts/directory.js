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
      .replace(/(?:宿舍|后勤|寝室)?报修/g, '维修').replace(/心理咨询|心理求助/g, '心理指导')
      .replace(/东校区|东校/g, '舜耕校区').replace(/西校区|西校|中心校区/g, '主校区')
      .replace(/南苑/g, '南院').replace(/校内110|校园报警|校内报警/g, '校园110');
  }
  function terms(value) {
    return normalize(value).replace(/(?:校内(?:短号)?|短号|尾号)\s*(?=\d{4,5}\b)/g, '')
      .replace(/(主校区|舜耕(?:校区)?|南院|医院)/g, ' $1 ').trim().split(/\s+/).filter(Boolean);
  }
  // 学校只公布了三种校内拨入规则。其他座机、校外电话和手机号不反推内线。
  function extension(digits) {
    return /^0531(?:8276[1-57-9]|89736|82970)\d{3}$/.test(digits) ? '6' + digits.slice(-4) : '';
  }
  function phoneIndex(name, title, lines) {
    const values = lines.map(normalize);
    const fields = [normalize(name), normalize(title), ...values];
    if (title === '校园110报警电话') fields.push('主校区');
    if (values.some(line => line.includes('(西)'))) fields.push('主校区');
    if (values.some(line => line.includes('(东)'))) fields.push('舜耕校区');
    const numbers = new Set();
    for (const value of values) {
      const digits = value.match(/^0531\d{8}(?!\d)|^1[3-9]\d{9}(?!\d)/)?.[0];
      const short = digits ? extension(digits) : value.match(/^校内\s*(6\d{4})(?!\d)/)?.[1];
      if (digits) numbers.add(digits.slice(-4));
      if (short) {
        numbers.add(short);
        numbers.add(short.slice(-4));
      }
    }
    return { text: fields.join('|'), numbers };
  }
  function matchPhone(index, words) {
    return words.every(word => /^\d{4,5}$/.test(word) ? index.numbers.has(word) : index.text.includes(word));
  }
  // 同一窗口可能有东西校区两条线。查询具体号码或校区时，先展示匹配的那条。
  function orderedLines(lines, words) {
    if (lines.length < 2) return lines;
    const number = words.find(word => /^\d{4,12}$/.test(word));
    const campus = words.find(word => /^(主校区|舜耕(?:校区)?)$/.test(word));
    if (!number && !campus) return lines;
    const match = lines.findIndex(line => matchPhone(phoneIndex('', '', [line]), [number || campus]));
    if (match <= 0) return lines;
    return [lines[match], ...lines.slice(0, match), ...lines.slice(match + 1)];
  }
  function addCopy(tel, value) {
    const copy = document.createElement('button');
    copy.className = 'ujn-copy-phone';
    copy.textContent = '复制';
    copy.type = 'button';
    copy.setAttribute('aria-label', '复制 ' + value.textContent);
    let timer;
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(value.textContent);
        copy.textContent = '已复制';
      } catch {
        window.getSelection()?.selectAllChildren(value);
        copy.textContent = '请手动复制';
      }
      copy.setAttribute('aria-label', copy.textContent + ' ' + value.textContent);
      clearTimeout(timer);
      timer = setTimeout(() => {
        copy.textContent = '复制';
        copy.setAttribute('aria-label', '复制 ' + value.textContent);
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
        var matches = Array.from(text.matchAll(/(?<!\d)(0531[-－ ]\d+|0\d{2,3}[-－ ]\d{7,8}|1[3-9]\d{9})(?!\d)(（(?:西|东|舜耕|转 \d{3})）)?/g));
        if (!matches.length) return;
        var fragment = document.createDocumentFragment();
        var end = 0;
        matches.forEach(function (match) {
          fragment.appendChild(document.createTextNode(text.slice(end, match.index)));
          var digits = match[1].replace(/[-－ ]/g, '');
          if (digits.startsWith('0531') && digits.length !== 12) {
            var warning = document.createElement('span');
            warning.className = 'ujn-unverified';
            warning.textContent = match[0] + '（号码位数异常，请核实）';
            fragment.appendChild(warning);
          } else {
            var a = document.createElement('a');
            a.href = 'tel:' + digits;
            var value = document.createElement('span');
            value.textContent = match[1];
            a.appendChild(value);
            var short = extension(digits);
            var label = match[2] || '';
            if (label === '（西）') label = '主校区' + label;
            if (label === '（东）') label = '舜耕校区' + label;
            if (short || label) {
              var note = document.createElement('small');
              note.textContent = [label, short && '校内 ' + short].filter(Boolean).join(' · ');
              a.appendChild(note);
            }
            a.className = 'ujn-dial';
            a.setAttribute('aria-label', '拨打 ' + a.textContent);
            fragment.appendChild(a);
            addCopy(a, value);
          }
          end = match.index + match[0].length;
        });
        fragment.appendChild(document.createTextNode(text.slice(end)));
        node.replaceWith(fragment);
      });
    });
  }
  const controllers = new WeakMap();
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
        return phone ? phoneIndex(name, cells[0], cells.slice(1).join('|').split('|')) : normalize([name, ...cells].join('|'));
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
    input.placeholder = phone ? '搜部门、业务或短号' : '搜省份或群信息';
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
    // 两套界面共用原表、分组状态和号码匹配规则；Vue 组件不复制或改写原始行。
    function apply(text) {
      var value = phone ? text : text.replace(/(自治区|特别行政区|省|市)(?=\s|$)/g, '');
      var words = terms(value);
      var query = words.length > 0;
      if (query && !searching) groups.forEach(function (g) { if (g.open !== null) g.open = g.block.open; });
      var count = 0;
      groups.forEach(function (g) {
        var found = 0;
        g.rows.forEach(function (row, i) {
          var matches = phone ? matchPhone(g.index[i], words) : words.every(word => g.index[i].includes(word));
          row.hidden = !matches;
          if (matches) found++;
        });
        g.block.hidden = found === 0;
        if (g.heading) g.heading.hidden = found === 0;
        if (g.open !== null) {
          g.block.open = query ? found > 0 : g.open;
          var summary = g.block.querySelector('summary');
          if (phone && summary) {
            summary.textContent = (query ? '匹配 ' : '共 ') + found + ' 条联系方式';
            if (g.heading) summary.setAttribute('aria-label', g.heading.textContent.trim() + '，' + summary.textContent);
          }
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
      const message = query ? (count ? '找到 ' + count + ' 条，匹配内容已展开。' : '没有匹配结果，试试其他关键词。')
        : '共 ' + count + ' 条信息' + (phone ? ' · 点击号码拨号' : ' · 点击链接加入群聊');
      return { count, message };
    }
    function filter() {
      const result = apply(input.value);
      controllers.get(root).result = result;
      status.textContent = result.message;
      return result.count;
    }
    input.addEventListener('input', filter);
    reset.addEventListener('click', function () { input.value = ''; filter(); input.focus(); });
    form.addEventListener('submit', function (event) { event.preventDefault(); if (input.isConnected) filter(); });
    controllers.set(root, { form, input, phone, groups, apply, label: label.textContent });
    filter();
    openSection();
    return { filter: filter, input: input, groups: groups };
  }
  // A deep link from search should expose the contacts under its heading.
  function openSection() {
    // WebKit 的即时换页可能在保留 URL 片段的同时清掉 :target。
    document.querySelector('.ujn-page--directory tr[aria-current="location"]')?.removeAttribute('aria-current');
    if (!location.hash) return;
    var heading = document.getElementById(location.hash.slice(1));
    if (!heading?.matches('.ujn-page--directory h2, .ujn-page--directory tr[id^="office-"]')) return;
    const row = heading.tagName === 'TR';
    if (heading.hidden || heading.closest('[hidden]')) {
      var input = document.getElementById('ujn-directory-query');
      if (input) {
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    var details = row ? heading.closest('details') : heading.nextElementSibling;
    if (details?.tagName === 'DETAILS') details.open = true;
    if (row) {
      heading.setAttribute('aria-current', 'location');
      heading.scrollIntoView?.({ block: 'start' });
    }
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
  window.UJNDirectory = { init, sync, source: root => controllers.get(root), dialLinks, normalize, terms, phoneIndex, matchPhone, orderedLines, addCopy };
})();
