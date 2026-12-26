// 字段不允许换行。处理 Excel 的引号、双引号转义和 CSV 字段内的逗号。
export function cells(line, separator = line.includes('\t') ? '\t' : ',') {
  const parts = [];
  let cell = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (quoted || !cell) quoted = !quoted;
      else cell += char;
    } else if (!quoted && char === separator) {
      parts.push(cell.trim());
      cell = '';
    } else cell += char;
  }
  if (quoted) throw new Error('引号不完整，请保持每门课一行。');
  parts.push(cell.trim());
  return parts;
}
