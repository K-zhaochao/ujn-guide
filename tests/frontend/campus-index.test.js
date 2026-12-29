import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { findPhones, findPlaces, isCampusTour, lookup, shortcuts, venue } from '../../docs/javascripts/campus-index.js';
import { mount } from '../../docs/javascripts/finder.js';
import { directContact } from '../../docs/javascripts/contacts.js';

const teaching = Array.from({ length: 14 }, (_, n) => ({
  campus: '主校区', url: 'main-campus/teaching-' + (n + 1) + '/',
  name: '第' + (n + 1) + '教学楼' + (n === 2 ? '（文学院）' : ''), sections: [], note: '',
}));
const places = [
  ...teaching,
  { campus: '主校区', url: 'main-campus/dormitories/', name: '学生公寓', note: '学1～学37', sections: [
    ['学1', '1'], ['学12', '12'], ['学25 & 学28', '25-28'],
  ] },
  { campus: '主校区', url: 'main-campus/express/', name: '快递站', note: '', sections: [
    ['北苑快递站', '_2'], ['南苑邮政快递站（已拆除）', '_3'],
  ] },
  { campus: '主校区', url: 'main-campus/canteen-2/', name: '第 2 食堂', note: '北苑第二食堂', sections: [] },
  { campus: '舜耕校区', url: 'shungeng-campus/canteen/', name: '食堂', note: '', sections: [['第六食堂', '_2']] },
  ...['主校区', '舜耕校区'].map((campus, i) => ({ campus, url: (i ? 'shungeng' : 'main') + '-campus/library/', name: '图书馆', note: '', sections: [] })),
];
const phones = [
  { name: '文学院', url: 'colleges/#_2', rows: [['教学管理办公室', ['0531-12345678', '0531-88888888（西）']], ['副院长室', ['0531-1234567']]] },
  { name: '医院', url: 'organizations/#_35', rows: [['药房、体检中心', ['0531-12345678', '0531-12345679']]] },
  { name: '教务处 招生办公室', url: 'organizations/#_13', rows: [['处长室', ['0531-99999999']], ['学籍管理科', ['0531-88881111']]] },
];

beforeAll(() => window.eval(readFileSync('docs/javascripts/directory.js', 'utf8')));
afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('地点通', () => {
  it('课表教室只命中唯一建筑，校区不明不误导，链接没有个人输入', () => {
    const points = [
      { name: '第10教学楼', campus: '主校区', id: 'main-t10' },
      { name: '第1教学楼', campus: '主校区', id: 'main-t1' },
      { name: '图书馆', campus: '主校区', id: 'main-library' },
      { name: '图书馆', campus: '舜耕校区', id: 'shungeng-library' },
    ];
    for (const text of ['J10-302', '十教 302', '第10教学楼A305', '主校区十教', '中心校区 第十教学楼 301教室']) {
      const hit = venue(points, text);
      expect(hit.url.endsWith('/site-guide/map/#main-t10')).toBe(true);
      expect(hit.label).toContain('第10教学楼');
    }
    for (const text of ['十教与一教', '舜耕十教', '图书馆', '1', '宿舍 302', '十教 临时开会', '']) {
      expect(venue(points, text)).toBeNull();
    }
    expect(venue(points, '舜耕图书馆').url.endsWith('#shungeng-library')).toBe(true);
  });

  it.each([
    ['一教', 'teaching-1/'], ['十一教', 'teaching-11/'], ['中心校区 十教', 'teaching-10/'],
    ['Ｊ１０', 'teaching-10/'], ['J01', 'teaching-1/'], ['二餐', 'canteen-2/'],
    ['寝室十二', 'dormitories/#12'], ['学二十八', 'dormitories/#25-28'],
    ['第 ２ 教学楼', 'teaching-2/'], ['教学楼7', 'teaching-7/'], ['第十三教学楼', 'teaching-13/'],
    ['北苑二食堂', 'canteen-2/'], ['舜耕 食堂', 'shungeng-campus/canteen/'],
    ['6食堂', 'canteen/#_2'], ['南苑快递', 'express/#_3'], ['学1', 'dormitories/#1'],
    ['学12', 'dormitories/#12'], ['宿舍 28', 'dormitories/#25-28'],
  ])('%s 只命中正确门牌和小节', (query, suffix) => {
    const hits = findPlaces(places, query);
    expect(hits).toHaveLength(1);
    expect(hits[0].url.endsWith(suffix)).toBe(true);
  });
  it('不混淆校区、虚构缺少的宿舍，也不为类别重复展开小节', () => {
    expect(findPlaces(places, '图书馆').map(h => h.campus)).toEqual(['主校区', '舜耕校区']);
    expect(findPlaces(places, '舜耕图书馆')).toHaveLength(1);
    expect(findPlaces(places, '快递')).toHaveLength(1);
    expect(findPlaces(places, '宿舍')).toHaveLength(1);
    expect(findPlaces(places, '学18')).toHaveLength(0);
    expect(findPlaces(places, '  ')).toHaveLength(0);
  });
  it('索引不得带出本站目录', () => {
    for (const url of ['https://example.org/', 'javascript:alert(1)', '../other/']) {
      expect(() => findPlaces([{ ...teaching[0], url }], '一教')).toThrow();
    }
  });
});

describe('电话检索', () => {
  it('四位精确匹配尾号，五位只匹配校内号，保留校方原始的东、西标记', () => {
    const data = [{ name: '号码', url: 'organizations/#_3', rows: [
      ['校园卡服务', ['0531-89736009（西）', '0531-89736033（东）']],
      ['维修热线', ['0531-82769000']],
      ['学院办公室', ['0531-82970603']],
      ['资料室', ['校内 60125（外线请核实）']],
      ['外线', ['0531-87169072']],
    ] }];
    const result = query => findPhones(data, query).map(hit => hit.title);
    for (const query of ['主校区校园卡', '东校区 一卡通', '校内短号 66009', '尾号6033', '６６０３３', '0531-89736009']) {
      expect(result(query)).toEqual(['校园卡服务']);
    }
    expect(result('69000')).toEqual(['维修热线']);
    expect(result('60603')).toEqual(['学院办公室']);
    expect(result('校内 60125')).toEqual(['资料室']);
    for (const query of ['8276', '69072', '0531', '8973', '97360', '主校区 9000']) {
      expect(result(query)).toEqual([]);
    }
    expect(result('9072')).toEqual(['外线']);
    for (const key of ['舜耕 校园卡', '66033', '6033', '0531-89736033']) {
      expect(findPhones(data, key)[0].lines[0]).toBe('0531-89736033（东）');
    }
    expect(data[0].rows[0][1][0]).toBe('0531-89736009（西）');
    const record = [{ name: '校内服务', url: 'organizations/#_2', rows: [
      ['窗口一', ['0531-82761122'], 'office-0123456789ab'], ['窗口二', ['0531-82762233'], 'http://example.org'],
    ] }];
    expect(findPhones(record, '61122')[0].rowUrl).toContain('organizations/#office-0123456789ab');
    expect(findPhones(record, '62233')[0].rowUrl).toContain('organizations/#_2');
  });
  it('搜索应急用语直接到两校区紧急电话面板', async () => {
    for (const term of ['校医院急诊', '舜耕校区校园报警电话', '校园110', '主校区110报警电话', '报警', '紧急联系']) {
      const [hit] = await shortcuts(term);
      expect(hit.url).toMatch(/phone-book\/#urgent$/);
    }
  });
  it('能用学生习惯的叫法找服务窗口，合列或不完整的号码不能置顶', () => {
    const data = [{ name: '窗口', url: 'organizations/#_1', rows: [
      ['校园网管理中心（网络运维）西/东', ['0531-12345678（西）', '0531-87654321（东）']],
      ['校园卡管理中心', ['0531-12345678']],
      ['公寓管理中心', ['0531-12345678']],
      ['后勤维修', ['0531-12345678']],
    ] }];
    for (const alias of ['校园网故障', '断网', '网络报修', '一卡通', '宿管', '报修']) {
      const hits = findPhones(data, alias);
      expect(hits).toHaveLength(1);
      expect(directContact(hits[0])).toBe(true);
    }
    expect(directContact(findPhones(phones, '副院长室')[0])).toBe(false);
    expect(directContact(findPhones(phones, '校医院')[0])).toBe(false);
  });

  it('支持跨字段、多关键词、反向和全角号码，两个号码间不能串号', () => {
    for (const term of ['教学 文学院', '学院 教学', '０５３１ １２３４５６７８ 文学院', '文学院 5678']) {
      expect(findPhones(phones, term).map(h => h.title)).toEqual(['教学管理办公室']);
    }
    expect(findPhones(phones, '56780531')).toHaveLength(0);
    expect(findPhones(phones, '  ')).toHaveLength(0);
  });
  it('业务优先、显示别名、保留多号码和原文备注', () => {
    expect(findPhones(phones, '教务处')[0].title).toBe('学籍管理科');
    expect(findPhones(phones, '招生办')).toHaveLength(2);
    expect(findPhones(phones, '校医院')[0].lines).toEqual(phones[1].rows[0][1]);
    expect(findPhones(phones, '文学院 教学')[0].lines[1]).toContain('（西）');
  });
});

function view(kind) {
  const page = readFileSync('docs/' + kind + '/index.md', 'utf8');
  document.body.innerHTML = page;
  const root = document.querySelector('[data-ujn-finder]');
  mount(root);
  mount(root);
  const input = root.querySelector('input');
  function search(value) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }
  return { root, input, search };
}
const ok = rows => ({ ok: true, json: async () => rows });

describe('学校服务入口', () => {
  it('转专业指南和专业查询分别定位，查询完全在站内', async () => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    for (const [query, anchor] of [['转专业名额', '#plans'], ['转专业条件', '#requirements'],
      ['转专业流程', '#apply'], ['如何转专业', ''], ['计科转专业', '#find=计科'],
      ['转专业 法学', '#find=法学'], ['信息学院转专业要求', '#find=信息学院']]) {
      const url = new URL((await shortcuts(query))[0].url);
      expect(url.pathname.endsWith('/green-book/major-transfer/guide/')).toBe(true);
      expect(decodeURIComponent(url.hash)).toBe(anchor);
    }
    expect(request).not.toHaveBeenCalled();
  });
  it('服务页与直达网址一致，输入别名不向学校发出查询', async () => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    const source = readFileSync('docs/tools/index.md', 'utf8').split('{ #official }')[1].split('## ')[0];
    const links = [...source.matchAll(/\[([^\]]+)\]\((https:\/\/[^)]+)\)\{ target="_blank" rel="noopener noreferrer" \}/g)];
    expect(links).toHaveLength(12);
    for (const [, title, url] of links) {
      expect(new URL(url).hostname.endsWith('.ujn.edu.cn')).toBe(true);
      expect(await shortcuts(title)).toMatchObject([{ title, url, external: true }]);
    }
    expect((await shortcuts('约座'))[0].url).toBe('https://seat.ujn.edu.cn/');
    expect((await shortcuts('校园 ＶＰＮ'))[0].area).toBe('生活');
    expect((await shortcuts('上课时间'))[0].url.endsWith('/school-calendar/#periods')).toBe(true);
    for (const [query, anchor] of [['主校区地址', '#arrival-main'], ['舜耕校区地址', '#arrival-shungeng'],
      ['入校路线', '#route'], ['校园卡丢了', '#q1'], ['补卡', '#replace'], ['圈存', '#q2'], ['校园卡余额', '#account']]) {
      expect(new URL((await shortcuts(query))[0].url).hash).toBe(anchor);
    }
    expect(request).not.toHaveBeenCalled();
  });
});

describe('主校区 3D 漫游', () => {
  it('全站直达使用固定站点，不向站外发送搜索词或请求模型', async () => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    for (const query of ['3D', '３ｄ 视角走济大', '3D校园地图', '主校区漫游', '云游济大']) {
      expect(await shortcuts(query)).toEqual([{
        label: '主校区', title: '3D 视角走济大', url: 'https://3d.济大资料.cc/', external: true,
      }]);
    }
    for (const other of ['校园', '主校区', '舜耕校区', '舜耕3D', '3D打印', '3d?keyword=宿舍']) {
      expect(isCampusTour(other)).toBe(false);
    }
    expect(request).not.toHaveBeenCalled();
  });

  it('地点通复用静态入口，回车可聚焦，清空后恢复普通检索', () => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);
    const { root, input, search } = view('site-guide');
    const tour = document.querySelector('a.ujn-tour');
    expect(tour.closest('[data-finder-browse]')).toBeNull();
    search('校园漫游');
    expect(root.querySelector('[role=status]').textContent).toContain('3D');
    expect(root.querySelectorAll('li')).toHaveLength(0);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(document.activeElement).toBe(tour);
    root.querySelector('[data-clear]').click();
    expect(document.activeElement).toBe(input);
    expect(root.querySelector('[role=status]').textContent).toContain('两个校区');
    expect(request).not.toHaveBeenCalled();
  });
});

describe('目录在即时导航下的加载与恢复', () => {
  it('不提前下载，失败可重试，慢响应不能盖住新词，分页后支持清除与再次搜索', async () => {
    const slow = Promise.withResolvers();
    const request = vi.fn().mockResolvedValueOnce({ ok: false }).mockReturnValueOnce(slow.promise)
      .mockImplementation(async url => ok(url.includes('phone-book/') ? phones : places));
    vi.stubGlobal('fetch', request);
    const { root, input, search } = view('site-guide');
    expect(root.hidden).toBe(false);
    const directory = document.querySelector('[data-place-directory]');
    expect(directory.hidden).toBe(false);
    expect(request).not.toHaveBeenCalled();
    search('十一教');
    expect(directory.hidden).toBe(true);
    await vi.waitFor(() => expect(root.textContent).toContain('暂时无法查找'));
    expect(directory.hidden).toBe(false);
    const fallback = document.querySelector('[data-finder-browse]');
    expect(fallback.hidden).toBe(false);
    expect(fallback.textContent).toContain('main-campus/index.md');
    expect(fallback.textContent).toContain('shungeng-campus/index.md');
    search('图书馆');
    search('教学楼');
    slow.resolve(ok(places));
    await vi.waitFor(() => expect(root.querySelectorAll('li')).toHaveLength(10));
    expect(directory.hidden).toBe(true);
    expect(root.querySelector('ul').textContent).not.toContain('舜耕校区');
    root.querySelector('[data-more]').click();
    expect(root.querySelectorAll('li')).toHaveLength(14);
    search('图书馆');
    await vi.waitFor(() => expect(root.querySelectorAll('li')).toHaveLength(2));
    root.querySelector('[data-scope="舜耕校区"]').click();
    await vi.waitFor(() => expect(root.querySelectorAll('li')).toHaveLength(1));
    expect(root.querySelector('li a').href).toContain('shungeng-campus/library/');
    search('一教');
    await vi.waitFor(() => expect(root.querySelector('[role=status]').textContent).toContain('其他校区'));
    root.querySelector('[data-scope=""]').click();
    await vi.waitFor(() => expect(root.querySelectorAll('li')).toHaveLength(1));
    root.querySelector('[data-clear]').click();
    expect(document.activeElement).toBe(input);
    expect(root.querySelectorAll('li')).toHaveLength(0);
    expect(directory.hidden).toBe(false);
    search('不在校内');
    await vi.waitFor(() => expect(root.textContent).toContain('没有找到'));
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls.every(([path]) => path.endsWith('/site-guide/finder.json'))).toBe(true);
    expect((await shortcuts('一教'))[0].exact).toBe('第1教学楼');
    expect((await shortcuts('学12'))[0].exact).toBe('学12');
    const college = await shortcuts('文学院');
    expect(college.map(hit => hit.label)).toEqual(['主校区', '电话']);
    expect(college.every(hit => !hit.exact)).toBe(true);
  });
  it('按原始部门置顶并保留来源，重访不丢失，不在本机存储易过期的号码', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok(phones)));
    const { root, search } = view('phone-book');
    const cards = () => document.querySelectorAll('.ujn-contact');
    await vi.waitFor(() => expect(cards()).toHaveLength(1));
    expect(cards()[0].querySelector('a').href).toContain('organizations/#_13');
    search('文学院');
    expect(document.querySelector('[data-contacts]').hidden).toBe(true);
    await vi.waitFor(() => expect(root.querySelectorAll('[data-pin]')).toHaveLength(1));
    root.querySelector('[data-pin]').click();
    expect(root.querySelector('[data-pin]').getAttribute('aria-pressed')).toBe('true');
    expect(JSON.stringify(localStorage)).not.toContain('12345678');
    search('');
    expect(cards()).toHaveLength(2);
    expect(cards()[0].textContent).toContain('教学管理办公室');
    view('phone-book');
    await vi.waitFor(() => expect(cards()).toHaveLength(2));
    expect(cards()[0].querySelector('a[href^="tel:"]').href).toBe('tel:053112345678');
    cards()[0].querySelector('[data-pin]').click();
    expect(cards()).toHaveLength(1);
  });
  it('不会主动拨号，复制失败可手选，合列不自行拆分，异常号码不可一键拨打', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok(phones)));
    const copy = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('拒绝'));
    vi.stubGlobal('navigator', { clipboard: { writeText: copy } });
    const { root, search } = view('phone-book');
    search('文学院');
    await vi.waitFor(() => expect(root.querySelectorAll('li')).toHaveLength(2));
    expect(root.querySelectorAll('[href^="tel:"]')).toHaveLength(2);
    root.querySelector('[data-scope="organizations"]').click();
    await vi.waitFor(() => expect(root.querySelector('[role=status]').textContent).toContain('其他类别'));
    expect(root.querySelectorAll('li')).toHaveLength(0);
    root.querySelector('[data-scope=""]').click();
    await vi.waitFor(() => expect(root.querySelectorAll('li')).toHaveLength(2));
    expect(root.querySelector('.ujn-unverified').textContent).toContain('位数异常');
    const buttons = root.querySelectorAll('.ujn-finder__number button');
    buttons[0].click();
    await vi.waitFor(() => expect(buttons[0].textContent).toBe('已复制'));
    expect(copy).toHaveBeenCalledWith('0531-12345678');
    buttons[1].click();
    await vi.waitFor(() => expect(buttons[1].textContent).toBe('请手动复制'));
    search('校医院');
    await vi.waitFor(() => expect(root.textContent).toContain('原表合列'));
    expect(root.querySelectorAll('li')).toHaveLength(1);
    expect((await shortcuts('教务处电话'))[0].url.endsWith('/organizations/#_13')).toBe(true);
    expect(await lookup('phone', '教务处')).toHaveLength(2);
  });
});
