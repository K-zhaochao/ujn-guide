import { readFileSync } from 'node:fs';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { floors, locate, roomQuery, positionOf } from '../../docs/javascripts/room-index.js';
import { filterPoints, findPlaces } from '../../docs/javascripts/campus-index.js';
import { mount } from '../../docs/javascripts/room-plan.js';

const html = readFileSync('docs/site-guide/main-campus/teaching-10.md', 'utf8').split('十教共有')[0];
const pages = [{ campus: '主校区', name: '第10教学楼', url: 'main-campus/teaching-10/',
  note: '', sections: [], points: [{ id: 'main-t10' }] }];

describe('第十教学楼原图与检索', () => {
  it('六层共有 117 个门牌，另有两处未标号场所，层内不重叠', () => {
    expect(floors.map(items => items.length)).toEqual([17, 18, 21, 21, 21, 21]);
    const ids = floors.flat().map(room => room.id);
    expect(ids.filter(id => /^\d+$/.test(id))).toHaveLength(117);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [index, items] of floors.entries()) {
      const cells = new Set();
      for (const room of items) {
        for (let y = room.row; y < room.row + room.span; y++) {
          expect(cells.has([room.col, y].join('/'))).toBe(false);
          cells.add([room.col, y].join('/'));
        }
        const hit = roomQuery('十教 ' + room.id);
        expect(hit.floor).toBe(index + 1);
        expect(hit.room).toEqual(room);
        expect(positionOf(hit)).not.toMatch(/undefined|NaN/);
      }
    }
  });
  it('一楼、二楼的特殊门牌与设施独立于三至六楼', () => {
    expect(locate(1, '113').room.label).toBe('113 · 值班室');
    expect(locate(2, '215').room.label).toBe('215 · 物业中心办公室');
    expect(locate(3, '315').room.label).toBe('315 室');
    expect(locate(6, '621').room.label).toBe('621 室');
    expect(roomQuery('十教艺术学院实验室').fragment).toBe('room-art-lab');
    expect(roomQuery('第10教学楼第五学术报告厅').fragment).toBe('room-hall-5');
    expect(positionOf(roomQuery('十教302'))).toContain('304');
    expect(positionOf(roomQuery('十教304'))).toContain('302');
  });
  it.each(['十教 302', 'Ｊ１０－３０２', '第十教学楼302室', '主校区 10 教 302教室', '中心校区J10·302'])(
    '将 %s 定位到门牌并保留楼栋地图', query => {
      const [hit] = findPlaces(pages, query);
      expect(hit.title).toContain('302');
      expect(hit.url.endsWith('/teaching-10/#room-302')).toBe(true);
      expect(hit.map.endsWith('/map/#main-t10')).toBe(true);
      expect(filterPoints(pages[0].points, query)).toEqual(pages[0].points);
    });
  it('楼层和房间分开识别，其他校区、缺号和更长的数字不产生误导', () => {
    expect(roomQuery('第十教学楼三楼').fragment).toBe('floor-3');
    expect(roomQuery('J10 6F').fragment).toBe('floor-6');
    expect(roomQuery('302', true).room.id).toBe('302');
    for (const input of ['302', '第10教七层', '十教115', '十教117', '十教217', '十教322',
      '舜耕十教302', '十一教302', '十教A302', 'J10-3020', '十教302电话']) {
      expect(roomQuery(input)).toBeNull();
    }
  });
});

describe('在教十平面图上切换和收藏', () => {
  const get = selector => document.querySelector(selector);
  const active = () => get('.room-unit[aria-pressed="true"]')?.dataset.room;
  beforeEach(() => {
    document.body.innerHTML = '<div class="ujn-page">' + html +
      '<a class="glightbox" href="3.webp"><img alt="第10教学楼3楼"></a></div>';
    history.replaceState({}, '', '/site-guide/main-campus/teaching-10/#room-302');
    mount(get('[data-room-plan]'));
  });
  afterEach(() => {
    document.body.replaceChildren();
    history.replaceState({}, '', '/');
  });
  it('直达、换层和点击房间会更新收藏目标，点击时保留键盘焦点', () => {
    const root = get('[data-room-plan]');
    mount(root);
    expect(get('.room-floors').childElementCount).toBe(6);
    expect(active()).toBe('302');
    expect(get('[data-floor-photo]').hidden).toBe(false);
    expect(get('[data-floor-photo]').href).toMatch(/3\.webp$/);
    expect(root.dataset.bookmark).toBe('room-302');
    get('[data-floor="2"]').click();
    expect(active()).toBeUndefined();
    expect(get('[data-floor-photo]').hidden).toBe(true);
    expect(location.hash).toBe('#floor-2');
    const room = get('[data-room="hall-5"]');
    room.focus();
    room.click();
    expect(document.activeElement).toBe(room);
    expect(root.dataset.bookmarkTitle).toBe('第五学术报告厅');
    expect(location.hash).toBe('#room-hall-5');
    expect(get('.room-info').textContent).toContain('东门');
    root.scrollIntoView = vi.fn();
    history.replaceState({}, '', '#room-619');
    window.dispatchEvent(new Event('ujn-fragment'));
    expect(active()).toBe('619');
    expect(root.scrollIntoView).toHaveBeenCalled();
  });
  it('边输入边定位，未命中时取消高亮，不把自由文本保存在地址中', () => {
    const input = get('input');
    const type = value => { input.value = value; input.dispatchEvent(new Event('input')); };
    type('６２０');
    expect(active()).toEqual('620');
    type('217');
    expect(active()).toBeUndefined();
    expect(get('.room-info').textContent).toContain('未标出');
    type('见面地点');
    expect(location.hash).toBe('#floor-2');
    get('[data-room-reset]').click();
    expect(input.value).toBe('');
    expect(document.activeElement).toBe(input);
  });
});
