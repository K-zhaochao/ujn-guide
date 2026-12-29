import { enhance, normalize, rootURL } from './runtime.js';
import PetGallery from './components/PetGallery.vue';

function start(page, deck, saved) {
  const filter = page.querySelector('.pet-filter');
  const input = filter?.querySelector('#pet-filter-input');
  const pager = page.querySelector('#pet-pager');
  if (!deck.isConnected || !pager || !input || deck.hasAttribute('data-gallery-live')) return false;
  if (filter.contains(document.activeElement) || pager.contains(document.activeElement)) return false;
  const base = rootURL();
  const rows = [...deck.querySelectorAll('.pet-card')].map(card => {
    const name = card.dataset.name;
    const link = card.querySelector('a.pet-card__plate');
    const path = link.href.slice(base.href.length);
    const photos = (card.dataset.photos || '').split('|').filter(Boolean).length;
    const item = { title: name + ' · 宠物收集录', path };
    return { card, name, match: normalize(name), photos, item };
  });
  if (!rows.length || !rows.every(({ item }) => saved.isBookmark(item))) return false;
  const initial = { ...deck.ujnGallery.current(), query: input.value };
  // 相册仍由原来的控制器管理，Vue 只接管搜索、收藏和分页，保留所有档案链接与照片。
  const original = [...pager.childNodes];
  pager.replaceChildren();
  deck.dataset.galleryLive = '';
  if (enhance(filter, PetGallery, { page, deck, pager, saved, rows, initial })) return true;
  delete deck.dataset.galleryLive;
  pager.replaceChildren(...original);
  deck.ujnGallery.setFilter(initial.query);
  return false;
}

export function attach(page, deck, saved) {
  if (deck.ujnGallery) return start(page, deck, saved);
  deck.addEventListener('ujn-gallery-ready', () => start(page, deck, saved), { once: true });
  return true;
}
