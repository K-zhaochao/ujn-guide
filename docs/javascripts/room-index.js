/* 第 10 教学楼。按项目收录的六张楼层原图逐格转录，坐标只表示图上的相对位置。
 * 左上角为 (1, 1)。保留楼梯和走廊的空隙。没有标明用途的门牌只展示号码。 */
export const building = 'main-campus/teaching-10/';

function floorPlan(floor) {
  const rooms = [];
  function add(col, row, id, name = '', span = 1) {
    const code = typeof id === 'number' ? String(floor * 100 + id) : id;
    const label = /^\d+$/.test(code) ? code + (name ? ' · ' + name : ' 室') : name;
    rooms.push({ id: code, label, col, row, span });
  }
  function line(row, start, ...numbers) {
    numbers.forEach((number, i) => add(start + i, row, number));
  }
  line(3, 2, 2, 6, 10);
  line(5, 2, 4, 8, 12);
  line(11, 2, 1, 3, 5);
  line(1, 8, 14, 16);
  add(10, 1, 18, floor === 1 ? '办公室' : '');
  if (floor === 1) {
    add(1, 7, 11, '办公室');
    add(6, 9, 13, '值班室');
    line(7, 8, 7, 9);
    add(11, 3, 'art-lab', '艺术学院实验室', 7);
  } else if (floor === 2) {
    add(1, 7, 11, '教师休息室');
    add(6, 9, 13, '电教值班室');
    add(8, 9, 15, '物业中心办公室');
    line(7, 8, 7, 9);
    add(11, 3, 'hall-5', '第五学术报告厅', 5);
  } else {
    add(1, 7, 19, '办公室');
    add(6, 9, 21, floor === 6 ? '' : '办公室');
    line(7, 8, 9, 13);
    line(9, 8, 7, 11, 15);
    add(11, 3, 20);
    add(11, 5, 17);
  }
  return rooms.sort((a, b) => a.row - b.row || a.col - b.col);
}

export const floors = [1, 2, 3, 4, 5, 6].map(floorPlan);

export function locate(floor, id) {
  const list = floors[floor - 1];
  if (!list) return null;
  if (!id) return { floor, title: floor + ' 楼平面图', fragment: 'floor-' + floor };
  const room = list.find(item => item.id === id);
  if (!room) return null;
  return { floor, room, title: room.label, fragment: 'room-' + id };
}

// 全站查询必须明确指向十教，避免把电话尾号、其他楼的教室或宿舍号误作门牌。
export function roomQuery(value, local = false) {
  const text = value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  const prefix = /^(?:(?:主|中心)校区)?(?:j10|第?(?:10|十)教(?:学楼|楼)?)[·#-]?/;
  if (!local && !prefix.test(text)) return null;
  const part = text.replace(prefix, '');
  const room = part.match(/^([1-6]\d\d)(?:教室|室)?$/);
  if (room) return locate(Number(room[1][0]), room[1]);
  const floor = part.match(/^第?([1-6一二三四五六])(?:层|楼|f)(?:平面图|地图)?$/);
  if (floor) return locate(Number(floor[1]) || '〇一二三四五六'.indexOf(floor[1]));
  if (/^第?[五5]学术报告厅$/.test(part) || part === 'hall-5') return locate(2, 'hall-5');
  if (part === '艺术学院实验室' || part === 'art-lab') return locate(1, 'art-lab');
  return null;
}

export function positionOf({ floor, room }) {
  const { col, row } = room;
  const n = floor * 100;
  if (col === 1) return '图左下 · 沿左侧走廊，在卫生间旁';
  if (col === 6) return floor === 1 ? '中部 · 南门旁' : '中部 · 两侧楼区之间，靠近楼梯';
  if (col === 11) {
    if (floor === 1) return '图右侧 · 沿花园右侧的长走廊';
    if (floor === 2) return '图右侧 · 靠近东门';
    return '图右侧 · 与 ' + (n + (row === 3 ? 17 : 20)) + ' 在同一侧';
  }
  if (row === 3 || row === 5) {
    const opposite = Number(room.id) + (row === 3 ? 2 : -2);
    return '图左侧 · 与 ' + opposite + ' 隔走廊相对';
  }
  const area = row === 11 ? '图左下' : row === 1 ? '图右上' : '图右下';
  if (row === 7) return area + (col === 8 ? ' · 在卫生间右侧' : ' · 在 ' + (n + (floor < 3 ? 7 : 9)) + ' 右侧');
  if (floor === 2 && row === 9) return area + ' · 靠近中间楼梯';
  const offset = col - (row === 11 ? 2 : 8);
  return area + ' · 本排从左数第 ' + (offset + 1) + ' 间';
}
