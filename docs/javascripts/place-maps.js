/* 地点通地图在首次展开时才创建 iframe。外链始终保留在模板之外。 */
(function () {
  'use strict';

  function showMaps(details) {
    if (!details.open) return;
    details.querySelectorAll(':scope > template[data-ujn-map]').forEach(template => {
      template.replaceWith(template.content);
    });
  }

  // toggle 不冒泡，捕获阶段委托可覆盖 Material 即时导航替换后的正文。
  document.addEventListener('toggle', event => {
    if (event.target.tagName === 'DETAILS') showMaps(event.target);
  }, true);

  function restoreOpenMaps() {
    document.querySelectorAll('details[open]').forEach(showMaps);
  }

  restoreOpenMaps();
  if (typeof document$ !== 'undefined') document$.subscribe(restoreOpenMaps);
})();
