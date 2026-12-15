/* 资源地址相对于本脚本，根目录和 GitHub Pages 子路径部署共用。
 * import() 只执行模块一次，模块各自订阅 document$ 处理回访和离开页面。 */
(function () {
  'use strict';

  // 只有不能绘制原生弹层、但支持带锚点的顶层弹窗时才加载替代控件。
  // 模块取不到时仍保留浏览器的选择器和系统配色。
  if ('showPopover' in HTMLElement.prototype && CSS.supports('position-area: bottom') &&
      !(CSS.supports('appearance: base-select') && CSS.supports('selector(select::picker(select))'))) {
    window.UJNSelects = root => import('./select-menu.js?v=20261215-1')
      .then(module => module.mount(root))
      .catch(error => console.warn('使用系统下拉框', error));
  }

  async function loadPageAssets() {
    const page = document.querySelector('.ujn-page');
    if (!page) return;
    try {
      const term = page.querySelector('[data-term-start]');
      if (term) (await import('./calendar.js?v=20261215-3')).mount(term);
      const finder = page.querySelector('[data-ujn-finder]');
      if (finder) (await import('./finder.js?v=20261215-4')).mount(finder);
      if (page.querySelector('[data-zc-calculator]')) {
        await import('../assets/zongce-calculator/calculator-core.js?v=20261215-1');
        await import('../assets/zongce-calculator/calculator.js?v=20261215-3');
      }
      if (page.querySelector('#pet-deck')) await import('../pets/gallery.js?v=20261009-4');
      if (page.querySelector('#ujn-changelog')) await import('./changelog.js?v=20261215-3');
      if (page.querySelector('#gh-issues')) await import('./github-issues.js?v=20261008-1');
      if (page.querySelector('template[data-ujn-map]')) await import('./place-maps.js?v=20261215-1');
    } catch (error) {
      console.error('页面功能加载失败', error);
      const status = page.querySelector('[data-zc-loading], .gh-issues__status');
      if (status) status.textContent = '暂时无法加载，请刷新页面重试。';
    }
  }

  if (typeof document$ !== 'undefined') document$.subscribe(loadPageAssets);
  else loadPageAssets();
})();
