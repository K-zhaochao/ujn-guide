import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const source = readFileSync(require.resolve('../../docs/javascripts/place-maps.js'), 'utf8');
const map = `<details><summary>学1地图</summary><template data-ujn-map>
  <div class="iframe-wrapper"><iframe title="学1地图" src="https://surl.amap.com/1"></iframe></div>
</template><a href="https://surl.amap.com/1">打开地图</a></details>`;

function toggle(details, open) {
  details.open = open;
  details.dispatchEvent(new Event('toggle'));
}

describe('地点通的折叠地图', () => {
  let navigate;
  beforeAll(() => {
    window.document$ = { subscribe(callback) { navigate = callback; } };
    window.eval(source);
  });

  it('只在首次展开时创建选中地图，重复展开复用 iframe', () => {
    document.body.innerHTML = map + map;
    expect(document.querySelector('iframe')).toBeNull();
    const first = document.querySelector('details');
    expect(first.querySelector('a').href).toBe('https://surl.amap.com/1');
    toggle(first, true);
    const frame = first.querySelector('iframe');
    expect(frame.src).toBe('https://surl.amap.com/1');
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    toggle(first, false);
    toggle(first, true);
    expect(first.querySelector('iframe')).toBe(frame);
  });

  it('即时导航后恢复已展开地图，嵌套折叠块保持关闭', () => {
    document.body.innerHTML = map.replace('<details>', '<details open>') + '<details open>' + map + '</details>';
    navigate();
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    toggle(document.querySelector('details details'), true);
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
  });
});
