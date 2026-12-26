/* 只读取小型 XLSX 里的表格数据。解压器随静态站发布，选择工作簿时才加载。
 * 工作表不插入 DOM，不执行公式、宏或链接。现有的成绩与课表解析器继续负责字段校验。 */
const MiB = 1024 * 1024;
const maxFile = 8 * MiB;
const tooLarge = '工作表过大，请只保留需要导入的区域，或复制单元格粘贴。';
const invalid = '无法读取工作簿，请使用完整、未加密的 XLSX 文件。';
const elements = (node, name) => [...node.getElementsByTagNameNS('*', name)];
const first = (node, name) => node.getElementsByTagNameNS('*', name)[0];

function unpack(bytes, { Unzip, UnzipInflate }) {
  const parts = new Map();
  const expected = /^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[\w.-]+\.xml)$/;
  let total = 0, count = 0;
  if (bytes.byteLength > maxFile) throw new Error(tooLarge);
  if (bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 || bytes[3] !== 4) throw new Error(invalid);
  // 流式解压不会自动发现被截断的 ZIP 目录。检查文件末尾的目录记录及注释长度。
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let complete = false;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === bytes.length) {
      complete = true;
      break;
    }
  }
  if (!complete) throw new Error(invalid);
  const archive = new Unzip(file => {
    if (++count > 1024) throw new Error(tooLarge);
    if (!expected.test(file.name)) return;
    if (parts.has(file.name)) throw new Error(invalid);
    if (file.originalSize > 4 * MiB || parts.size >= 36) throw new Error(tooLarge);
    parts.set(file.name, null);
    const decode = new TextDecoder('utf-8', { fatal: true });
    let size = 0, text = '';
    file.ondata = (error, chunk, last) => {
      if (error) throw new Error(invalid);
      total += chunk.length;
      size += chunk.length;
      if (total > 12 * MiB || size > 4 * MiB) throw new Error(tooLarge);
      text += decode.decode(chunk, { stream: !last });
      if (!last) return;
      if (file.originalSize != null && size !== file.originalSize) throw new Error(invalid);
      parts.set(file.name, text);
    };
    file.start();
  });
  archive.register(UnzipInflate);
  try {
    for (let i = 0; i < bytes.length; i += 4096) {
      archive.push(bytes.subarray(i, i + 4096), i + 4096 >= bytes.length);
    }
  } catch (error) {
    throw new Error(error.message === tooLarge ? tooLarge : invalid);
  }
  return parts;
}

function xml(text, root) {
  if (!text || /<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error(invalid);
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (first(doc, 'parsererror') || doc.documentElement.localName !== root) throw new Error(invalid);
  return doc;
}

// 富文本可由多个片段拼成，拼音注解不属于单元格的值。
function richText(node) {
  return elements(node, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
}

function valueOf(cell, strings) {
  const type = cell.getAttribute('t') || 'n';
  const raw = first(cell, 'v')?.textContent ?? '';
  if (first(cell, 'f')) {
    throw new Error('表中有公式，请将所需区域复制为值，或直接粘贴表格内容。');
  }
  if (type === 'inlineStr') return richText(cell);
  if (raw === '') return '';
  if (type === 's') {
    if (!/^\d+$/.test(raw) || strings[Number(raw)] == null) throw new Error(invalid);
    return strings[Number(raw)];
  }
  if (type === 'e') throw new Error('表中有错误值，请检查单元格。');
  return raw;
}

function readRows(text, strings, forCourse) {
  const doc = xml(text, 'worksheet');
  const data = first(doc, 'sheetData');
  if (!data) throw new Error(invalid);
  const rows = [];
  let cells = 0, characters = 0;
  for (const row of data.children) {
    if (row.localName !== 'row' || ['true', '1'].includes(row.getAttribute('hidden'))) continue;
    const values = [];
    let next = 0;
    for (const cell of row.children) {
      if (cell.localName !== 'c') continue;
      const reference = cell.getAttribute('r');
      const column = reference?.match(/^([A-Z]{1,3})[1-9]\d*$/)?.[1];
      if (reference && !column) throw new Error(invalid);
      const index = column ? [...column].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : next;
      if (index < next) throw new Error(invalid);
      next = index + 1;
      const value = valueOf(cell, strings).trim();
      if (!value) continue;
      if (index >= 64 || value.length > 32768 || ++cells > 16000 || (characters += value.length) > 1024 * 1024) {
        throw new Error(tooLarge);
      }
      if (forCourse && /[\r\n\t]/.test(value)) throw new Error('请将每门课放在一行，单元格内不要换行。');
      while (values.length < index) values.push('');
      values.push(value);
    }
    if (values.length) rows.push(values);
    if (rows.length > 2000) throw new Error(tooLarge);
  }
  if (!rows.length) throw new Error('此工作表没有可读取的内容。');
  // 保留空列和引号。成绩横表末尾的空分数也须与表头对齐。
  const width = !forCourse && rows.length === 2 ? rows[0].length : 0;
  return rows.map(row => {
    while (row.length < width) row.push('');
    return row.map(value => /["\r\n\t]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value).join('\t');
  }).join('\n');
}

export function workbook(bytes, codec) {
  const parts = unpack(bytes, codec);
  const book = xml(parts.get('xl/workbook.xml'), 'workbook');
  const links = xml(parts.get('xl/_rels/workbook.xml.rels'), 'Relationships');
  const paths = new Map();
  for (const rel of elements(links, 'Relationship')) {
    if (rel.getAttribute('TargetMode') === 'External') continue;
    const path = rel.getAttribute('Target')?.match(/^(?:\/xl\/|\.\/)?(worksheets\/[\w.-]+\.xml)$/)?.[1];
    if (path) paths.set(rel.getAttribute('Id'), 'xl/' + path);
  }
  const sheets = [];
  for (const sheet of elements(book, 'sheet')) {
    if (['hidden', 'veryHidden'].includes(sheet.getAttribute('state'))) continue;
    const id = [...sheet.attributes].find(attr => attr.localName === 'id')?.value;
    const path = paths.get(id);
    if (path && parts.has(path)) sheets.push({ path, name: sheet.getAttribute('name') || '工作表 ' + (sheets.length + 1) });
  }
  if (!sheets.length) throw new Error('未找到可见的工作表，请检查文件或直接粘贴表格。');
  let strings = [];
  if (parts.has('xl/sharedStrings.xml')) {
    const data = xml(parts.get('xl/sharedStrings.xml'), 'sst');
    strings = elements(data, 'si').map(richText);
  }
  return {
    names: sheets.map(item => item.name),
    text(index, kind) {
      if (!sheets[index]) throw new Error('请先选择工作表。');
      return readRows(parts.get(sheets[index].path), strings, kind === 'course');
    },
  };
}

export async function openWorkbook(file) {
  if (file.size > maxFile) throw new Error(tooLarge);
  const url = new URL('../assets/workbook/fflate.js?v=0.8.4', import.meta.url);
  const codec = await import(/* @vite-ignore */ url.href);
  return workbook(new Uint8Array(await file.arrayBuffer()), codec);
}
