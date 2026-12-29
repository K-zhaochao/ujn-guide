/* 往年计划在发布页内。查询无需远程请求，返回本页时恢复本次查找。 */
import { bindQuery, compact, terms, includes, inSchool } from './major-names.js?v=20261226-1';

let previous = '';
const expanded = new Set();

export function historyLinks(page) {
  for (const link of page.querySelectorAll('[data-history-link]')) {
    link.hash = 'find=' + encodeURIComponent(link.dataset.historyLink);
  }
}

export function mount(root, createView) {
  if (root.dataset.ready) return;
  const groups = Array.from(root.querySelectorAll('.ujn-transfer-school'), node => {
    const school = node.querySelector('[data-school]').dataset.school;
    const rows = Array.from(node.querySelectorAll('[data-categories]'), row => ({
      row, name: compact(row.querySelector('strong').textContent), category: compact(row.dataset.categories),
    }));
    return { node, school, rows };
  });
  if (!groups.length) return;
  root.dataset.ready = 'true';
  const controls = root.querySelector('[data-transfer-controls]');
  const input = controls.querySelector('input');
  const clear = controls.querySelector('[data-transfer-clear]');
  const status = controls.querySelector('[role=status]');
  const chips = controls.querySelectorAll('[aria-pressed]');

  function update(value = input.value) {
    previous = value;
    const keywords = terms(previous);
    let count = 0;
    let schools = 0;
    for (const { node, school, rows } of groups) {
      let matches = 0;
      for (const { row, name, category } of rows) {
        row.hidden = !keywords.every(word => inSchool(school, word) || includes(name, word) || includes(category, word));
        if (!row.hidden) matches++;
      }
      node.hidden = !matches && !keywords.every(word => inSchool(school, word));
      if (!node.hidden) schools++;
      node.open = keywords.length ? !node.hidden : expanded.has(school);
      count += matches;
    }
    const message = schools ? schools + ' 个学院 · ' + count + ' 个专业方向' :
      '往年汇总里没有匹配项，可以换用学院名，或查看下方的官方方案。';
    if (controls.contains(input)) {
      for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.textContent === previous.trim()));
      clear.hidden = !previous;
      status.textContent = message;
    }
    return { message, schools };
  }
  for (const { node, school } of groups) {
    node.addEventListener('toggle', () => {
      if (previous || !root.isConnected) return;
      if (node.open) expanded.add(school);
      else expanded.delete(school);
    });
  }

  const focus = () => groups.find(group => !group.node.hidden)?.node.querySelector('summary').focus();
  if (createView?.({
    groups, previous, update, focus,
    bind: receive => bindQuery(root, () => receive(root.querySelector('input').value), '#plans'),
  })) {
    controls.hidden = false;
    return;
  }
  input.addEventListener('input', event => { if (!event.isComposing) update(); });
  input.addEventListener('compositionend', () => update());
  input.addEventListener('keydown', event => {
    if (event.isComposing || event.key !== 'Enter' || !input.value) return;
    event.preventDefault();
    focus();
  });
  clear.addEventListener('click', () => {
    input.value = '';
    update();
    input.focus();
  });
  for (const chip of chips) chip.addEventListener('click', () => {
    input.value = previous === chip.textContent ? '' : chip.textContent;
    update();
  });

  input.value = previous;
  controls.hidden = false;
  if (!bindQuery(root, update, '#plans')) update();
}
