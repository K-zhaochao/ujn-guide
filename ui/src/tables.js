// 只处理表头清楚的普通宽表和已标注两级表头的推免附件，保留其他纸质表格和交互工具。
const flat = value => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '');

export function readTable(table) {
  if (table.className || !table.tHead || table.tBodies.length !== 1 ||
      table.tFoot || table.caption || table.querySelector('input,button,select,textarea,table')) return;
  const header = table.tHead.rows;
  const recommendation = table.hasAttribute('data-recommendation') && header.length === 2 &&
    header[0].cells.length === 4 && header[0].cells[3].colSpan === 2 && header[1].cells.length === 2;
  if (!recommendation && (header.length !== 1 || table.querySelector('thead [rowspan],thead [colspan]'))) return;
  if (table.querySelector('tbody [rowspan],tbody [colspan]')) return;
  const heads = recommendation ? [...Array.from(header[0].cells).slice(0, 3), ...header[1].cells] : Array.from(header[0].cells);
  const labels = heads.map((cell, i) => cell.textContent.trim() + (recommendation && i >= 3 ? '（分）' : ''));
  const rows = Array.from(table.tBodies[0].rows);
  if (heads.length < 4 || rows.length < 3 || labels.some(label => !label || label.length > 32) ||
      rows.some(row => row.cells.length !== heads.length || !row.textContent.trim())) return;

  // 五分制、五级制各自对应相邻绩点。重复的表头不能用作对象键。
  const grade = labels.length % 2 === 0 && labels.every((label, i) =>
    i % 2 ? label === '对应绩点' : ['五分制', '五级制', '百分制'].includes(label));
  const columns = grade ? labels.filter((_, i) => !(i % 2)) : [];
  if (!grade && new Set(labels).size !== labels.length) return;
  const titleColumn = recommendation ? 1 : labels.findIndex(label => /^(?:名称|赛事名称|荣誉名称|主要任务|奖励类别)$/.test(label));
  // 仅这些表格的空白首列明确延续上一项，不能把分数或申请表留白补成上一行的数据。
  const continuation = (labels[0] === '赛事名称' && labels[1] === '细分赛道') ||
    (labels[0] === '奖励类别' && labels[1] === '细分层级');
  const repeated = recommendation ? [0, 1] : continuation ? [0] : [];
  let parent = [];
  const records = rows.map(row => {
    const cells = Array.from(row.cells);
    const values = cells.map(cell => flat(cell.textContent));
    const continued = repeated.length && repeated.every(i => !values[i]) ? parent : [];
    if (continued.length) continued.forEach((value, i) => { values[i] = flat(value); });
    else parent = repeated.map(i => cells[i].textContent.trim());
    return { row, cells, values, continued };
  });
  return { table, heads, labels, columns, records, titleColumn };
}

export function matchRow(record, query, index = -1) {
  // 切换记分制只省略两格均为占位符的行，0、<60 和原始数值区间全部保留。
  if (index >= 0) return record.values.slice(index * 2, index * 2 + 2).some(value => !/^[-–—]*$/.test(value));
  const words = query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return words.every(word => record.values.some(value =>
    /^(?:i{1,3}|iv|v)$/.test(word) ? value === word : value.includes(word)));
}

export function describeTable(table, parent) {
  const before = [...parent.querySelectorAll('h1,h2,h3,h4,h5,h6,table')];
  const heading = before.slice(0, before.indexOf(table)).reverse().find(node => node.matches('h1,h2,h3,h4,h5,h6'));
  const title = heading?.cloneNode(true);
  for (const icon of title?.querySelectorAll('.headerlink, button, svg, [aria-hidden=true]') || []) icon.remove();
  return title?.textContent.trim().replace(/^[^\p{L}\p{N}]+/u, '') || '本节';
}

// 只设置展示属性，不重新解析、复制或替换单元格。卸载时撤销本组件的修改。
export function configureTable(data, title) {
  const { table, heads, labels, records, titleColumn, columns } = data;
  const changed = [];
  function add(node, attr, value) {
    if (node.hasAttribute(attr)) return;
    node.setAttribute(attr, value);
    changed.push([node, attr]);
  }
  if (!table.hasAttribute('aria-labelledby')) add(table, 'aria-label', title + '表格');
  add(table, 'role', 'table');
  add(table.tHead, 'role', 'rowgroup');
  add(table.tBodies[0], 'role', 'rowgroup');
  for (const row of table.tHead.rows) add(row, 'role', 'row');
  for (const head of heads) {
    add(head, 'role', 'columnheader');
    add(head, 'scope', 'col');
  }
  for (const { row, cells, continued } of records) {
    add(row, 'role', 'row');
    const name = continued[titleColumn] || cells[titleColumn]?.textContent.trim();
    continued.forEach((value, i) => {
      add(cells[i], 'data-continued', value);
      add(cells[i], 'aria-label', '承接上项，' + value);
    });
    if (name) {
      for (const link of row.querySelectorAll('a[href]')) {
        if (link.textContent.trim() === '查看') add(link, 'aria-label', '查看' + name + '的详细办法');
      }
    }
    cells.forEach((cell, i) => {
      add(cell, 'role', 'cell');
      if (!columns.length) {
        add(cell, 'data-cell-label', labels[i]);
        if (i === titleColumn) add(cell, 'data-row-title', '');
      }
    });
  }
  return () => {
    for (const [node, attr] of changed) node.removeAttribute(attr);
    delete table.dataset.tableView;
    for (const node of table.querySelectorAll('[data-cell-away]')) node.removeAttribute('data-cell-away');
  };
}
