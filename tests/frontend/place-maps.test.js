import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { bindPlaceMaps } from '../../docs/javascripts/place-maps.js';
import { mountPlacePreview } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';

const map = '<details><summary>查看第2教学楼地图</summary><div class="place-map">' +
  '<div data-ujn-map="main" data-original="original.webp"><div class="place-sheet">' +
  '<img src="map-main.svg" width="2400" height="1234" alt="主校区示意图">' +
  '<span style="left:14.375%;top:61.35%" data-point="main-t2">第2教学楼</span>' +
  '</div></div><a href="../../map/#main-t2">校区地图</a></div></details>';

function page(html) {
  document.body.innerHTML = '<main>' + html + '</main>';
  return document.querySelector('main');
}
function toggle(details, open) {
  details.open = open;
  details.dispatchEvent(new Event('toggle'));
}
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
});

describe('地点通的折叠地图', () => {
  it('首屏可直接看本地底图和标记，首次展开才启用交互，不重复挂载', async () => {
    const root = page(map + map);
    const mount = vi.fn(host => { host.dataset.campusComponent = 'PlacePreview'; });
    bindPlaceMaps(root, mount);
    bindPlaceMaps(root, mount);
    expect(mount).not.toHaveBeenCalled();
    const first = root.querySelector('details');
    expect(first.querySelector('img').src).toMatch(/map-main\.svg$/);
    expect(first.querySelector('a').hash).toBe('#main-t2');
    toggle(first, true);
    await nextTick();
    toggle(first, false);
    toggle(first, true);
    expect(mount).toHaveBeenCalledOnce();
    const source = mount.mock.calls[0][1];
    expect(source).toMatchObject({ campus: 'main', width: 2400, height: 1234 });
    expect(source.points[0]).toMatchObject({ id: 'main-t2', name: '第2教学楼' });
    expect(source.points[0].x).toBeCloseTo(.14375, 5);
    expect(source.points[0].y).toBeCloseTo(.6135, 5);
  });

  it('即时导航时识别已展开的地图，嵌套折叠块独立触发，加载期间去重', () => {
    const root = page(map.replace('<details>', '<details open>') + '<details open>' + map + '</details>');
    const mount = vi.fn(() => Promise.resolve(false));
    bindPlaceMaps(root, mount);
    expect(mount).toHaveBeenCalledOnce();
    const nested = root.querySelector('details details');
    toggle(nested, true);
    toggle(nested, false);
    toggle(nested, true);
    expect(mount).toHaveBeenCalledTimes(2);
  });

  it('组件到达时折叠已关闭或页面已离开，保留原图', async () => {
    const root = page(map);
    const host = root.querySelector('[data-ujn-map]');
    const image = host.querySelector('img');
    expect(await mountPlacePreview(root, host, {})).toBe(false);
    root.querySelector('details').open = true;
    root.remove();
    expect(await mountPlacePreview(root, host, {})).toBe(false);
    expect(host.querySelector('img')).toBe(image);
  });

  it('周边索引失败时目标仍可见，示意图失败重试原图，两者都失败仍有入口', async () => {
    const root = page(map.replace('<details>', '<details open>'));
    const host = root.querySelector('[data-ujn-map]');
    const nearby = vi.fn().mockRejectedValue(new Error('offline'));
    const mounted = await mountPlacePreview(root, host, {
      src: 'map-main.svg', original: 'original.webp', width: 2400, height: 1234, alt: '主校区示意图',
      campus: 'main', points: [{ id: 'main-t2', name: '第2教学楼', x: .14375, y: .6135 }], nearby,
    });
    expect(mounted).toBe(true);
    expect(nearby).toHaveBeenCalledOnce();
    expect(host.querySelector('[data-point]').textContent).toBe('第2教学楼');
    host.querySelector('img').dispatchEvent(new Event('error'));
    await nextTick();
    expect(host.querySelector('img').src).toMatch(/original\.webp$/);
    host.querySelector('img').dispatchEvent(new Event('error'));
    await nextTick();
    expect(host.querySelector('[role=status] a').hash).toBe('#main-t2');
  });
});
