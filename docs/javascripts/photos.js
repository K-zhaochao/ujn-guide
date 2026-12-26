/* 原图链接和本地库由 mkdocs-glightbox 提供。只在有相册的正文中加载。
 * 即时导航离开时释放旧页面的图片和事件，访问其他页面不会继续下载照片。 */
import '../assets/javascripts/glightbox.min.js';

let active;
function release() {
  if (!active || active.page.isConnected) return;
  active.gallery.destroy();
  active = null;
}
if (typeof document$ !== 'undefined') document$.subscribe(release);

export function mount(page) {
  release();
  if (!page.isConnected || active?.page === page) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gallery = window.GLightbox({
    selector: '.ujn-page a.glightbox',
    loop: false, touchNavigation: true, preload: false, keyboardNavigation: false,
    openEffect: reduced ? 'none' : 'zoom',
    closeEffect: reduced ? 'none' : 'zoom',
    slideEffect: reduced ? 'none' : 'slide',
  });
  active = { page, gallery };
  let trigger, counter, caption;
  const update = () => {
    if (!counter) return;
    const index = gallery.getActiveSlideIndex();
    const slides = gallery.elements;
    const text = slides[index]?.node?.querySelector('img')?.alt;
    caption.textContent = text || '查看图片';
    counter.textContent = (index + 1) + ' / ' + slides.length;
    // 相册库会为整组图片预建空节点，只把当前一张暴露给辅助技术。
    gallery.modal.querySelectorAll('.gslide').forEach((slide, i) => {
      slide.inert = index !== i;
    });
    for (const button of gallery.modal.querySelectorAll('.gprev, .gnext')) {
      button.setAttribute('aria-disabled', String(button.classList.contains('disabled')));
    }
  };

  function navigate(event) {
    event.stopPropagation();
    if (event.key === 'Escape') gallery.close();
    else if (event.key === 'ArrowLeft') gallery.prevSlide();
    else if (event.key === 'ArrowRight') gallery.nextSlide();
    else if (event.key === 'Tab') {
      const buttons = [...gallery.modal.querySelectorAll('.gbtn:not(.disabled)')].filter(b => b.getClientRects().length);
      if (!buttons.length) return;
      const index = buttons.indexOf(document.activeElement);
      const next = index + (event.shiftKey ? -1 : 1);
      buttons[(next + buttons.length) % buttons.length].focus({ preventScroll: true });
    } else return;
    event.preventDefault();
  }

  // 在查看器隐藏页面其余部分之前移走焦点，关闭时再回到这张图。
  page.addEventListener('click', event => {
    const floor = event.target.closest('[data-floor-photo]');
    if (floor && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      const index = gallery.elements.findIndex(item => item.node?.href === floor.href);
      if (index < 0) return;
      event.preventDefault();
      trigger = floor;
      floor.blur();
      gallery.openAt(index);
      return;
    }
    const photo = event.target.closest('a.glightbox');
    if (!photo) return;
    trigger = photo;
    photo.blur();
  }, true);
  gallery.on('open', () => {
    const dialog = gallery.modal;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', '查看图片');
    for (const [key, name] of [['gclose', '关闭图片'], ['gprev', '上一张'], ['gnext', '下一张']]) {
      dialog.querySelector('.' + key)?.setAttribute('aria-label', name);
    }
    const status = document.createElement('div');
    status.className = 'ujn-photo-caption';
    status.setAttribute('role', 'status');
    caption = document.createElement('span');
    counter = document.createElement('span');
    counter.className = 'ujn-photo-count';
    status.append(caption);
    if (gallery.elements.length > 1) status.append(counter);
    dialog.append(status);
    dialog.addEventListener('keydown', navigate);
    update();
    dialog.querySelector('.gclose')?.focus({ preventScroll: true });
  });
  gallery.on('slide_changed', update);
  gallery.on('close', () => {
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    caption = counter = trigger = null;
  });
}
