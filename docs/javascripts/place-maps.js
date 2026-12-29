// 本地底图、目的地和导航链接均随正文发布。展开后才取周边地名并启用缩放。
const bound = new WeakSet();
export function bindPlaceMaps(page, mount) {
  if (bound.has(page)) return;
  bound.add(page);
  const loading = new WeakSet();
  async function show(details) {
    if (!details.open) return;
    const host = details.querySelector(':scope > .place-map > [data-ujn-map]');
    if (!host?.isConnected || host.dataset.campusComponent || loading.has(host)) return;
    const image = host.querySelector('img');
    if (!image) return;
    const points = [...host.querySelectorAll('[data-point]')].map(pin => ({
      id: pin.dataset.point, name: pin.textContent,
      x: parseFloat(pin.style.left) / 100, y: parseFloat(pin.style.top) / 100,
    }));
    const source = {
      src: image.src, original: host.dataset.original, alt: image.alt, campus: host.dataset.ujnMap, points,
      width: Number(image.getAttribute('width')),
      height: Number(image.getAttribute('height')),
      async nearby() {
        const { mapPoints } = await import('./campus-index.js?v=20261229-1');
        return (await mapPoints()).filter(point => point.id.startsWith(this.campus + '-'));
      },
    };
    if (!source.width || !source.height) return;
    loading.add(host);
    try {
      await mount(host, source);
    } finally {
      loading.delete(host);
    }
  }
  // toggle 不冒泡。监听正文，页面离开时无需保留旧页面的监听器。
  page.addEventListener('toggle', event => {
    if (event.target.tagName === 'DETAILS') show(event.target);
  }, true);
  page.querySelectorAll('details[open]').forEach(show);
}
