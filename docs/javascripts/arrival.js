import { element, icon, notice, records } from './personal.js?v=20261226-1';

const campuses = ['main', 'shungeng'];
const names = ['主校区', '舜耕校区'];
export const preference = records('arrival-campus-v1', key => campuses.includes(key));
export const completed = records('arrival-v1', key =>
  typeof key === 'string' && /^(?:(?:main|shungeng)-(?:gates|dorm|food|class)|shared-(?:card|week|contact|clubs))$/.test(key));

window.addEventListener('storage', event => {
  if (!event.key || event.key === completed.name) {
    document.querySelector('[data-arrival-progress]')?.dispatchEvent(new Event('progresschange'));
  }
});

for (const type of ['hashchange', 'ujn-fragment']) {
  window.addEventListener(type, () => {
    document.querySelector('[data-arrival-progress]')?.dispatchEvent(new Event('arrivallocation'));
  });
}

const controllers = new WeakMap();
export function prepare(page) {
  const panel = page?.querySelector('[data-arrival-progress]');
  if (!panel?.isConnected || panel.dataset.ready) return;
  if (controllers.has(panel)) return controllers.get(panel);
  const tabs = [...page.querySelectorAll('.tabbed-set > input[type=radio]')];
  const slots = [...page.querySelectorAll('[data-arrival]')];
  if (tabs.length !== campuses.length || !slots.length) return;
  const hint = panel.querySelector('small')?.textContent;
  const tasks = new Map();
  const current = () => Math.max(0, tabs.findIndex(tab => tab.checked));
  const visible = key => key.startsWith('shared-') || key.startsWith(campuses[current()] + '-');

  for (const card of page.querySelectorAll('[data-campus-address]')) {
    const button = card.querySelector('[data-address-copy]');
    const address = card.querySelector('strong').textContent + ' ' + card.querySelector('span').textContent;
    card.querySelector('strong').prepend(icon('place'));
    button.hidden = false;
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(address);
        notice(card.dataset.campusAddress + '地址已复制');
      } catch {
        window.prompt('复制' + card.dataset.campusAddress + '地址', address);
      }
    });
  }

  function refresh() {
    const done = new Set(completed.read());
    let total = 0, checked = 0;
    for (const [id, box] of tasks) {
      box.checked = done.has(id);
      if (visible(id)) {
        total++;
        if (box.checked) checked++;
      }
    }
    const title = names[current()] + ' · ' + (checked === total ? '清单已完成' : '已完成 ' + checked + ' / ' + total + ' 项');
    const pending = [...tasks].filter(([id, box]) => visible(id) && !box.checked).map(([, box]) => box);
    controller.state = { title, checked, total, pending };
    panel.dispatchEvent(new Event('arrivalupdate'));
  }

  for (const slot of slots) {
    const item = slot.closest('li');
    const title = item.querySelector('strong');
    const id = slot.dataset.arrival;
    const label = element('label');
    const box = element('input');
    box.type = 'checkbox';
    box.id = 'arrival-' + id;
    box.setAttribute('aria-label', title.textContent);
    item.parentElement.classList.add('ujn-arrival-list');
    tasks.set(id, box);
    label.append(box, title);
    slot.replaceWith(label);
    box.addEventListener('change', () => {
      const done = new Set(completed.read());
      if (box.checked) done.add(id);
      else done.delete(id);
      completed.write([...done]);
      refresh();
    });
  }
  const destination = () => campuses.findIndex(key => location.hash === '#arrival-' + key);
  let followingLink = false;
  function selectCampus(index) {
    if (index === -1 || tabs[index].checked) return;
    followingLink = true;
    tabs[index].checked = true;
    tabs[index].dispatchEvent(new Event('change', { bubbles: true }));
    followingLink = false;
  }
  function followAddress() {
    const index = destination();
    if (index === -1) return;
    selectCampus(index);
    page.querySelector('#arrival-' + campuses[index])?.scrollIntoView?.({ block: 'start' });
  }
  if (destination() !== -1) followAddress();
  else if (!location.hash.startsWith('#__tabbed')) selectCampus(campuses.indexOf(preference.read()[0]));
  for (const tab of tabs) tab.addEventListener('change', () => {
    if (!followingLink) {
      preference.write([campuses[current()]]);
      if (destination() !== -1) {
        history.replaceState(history.state, '', location.pathname + location.search + '#arrival-' + campuses[current()]);
      }
    }
    refresh();
  });
  panel.addEventListener('arrivallocation', followAddress);
  function reset() {
    if (!window.confirm('重置' + names[current()] + '的到校任务和两个校区共用的开学第一周任务？')) return;
    completed.write(completed.read().filter(key => !visible(key)), '已重置当前清单');
    refresh();
  }
  panel.addEventListener('progresschange', refresh);
  const controller = { panel, hint, reset, tasks };
  controllers.set(panel, controller);
  refresh();
  return controller;
}

export function mount(page) {
  const controller = prepare(page);
  if (!controller) return;
  const { panel } = controller;
  const bar = panel.querySelector('progress');
  const reset = panel.querySelector('[data-reset-progress]');
  const count = panel.querySelector('[data-arrival-count]');
  function render() {
    const { title, checked, total } = controller.state;
    bar.max = total;
    bar.value = checked;
    count.textContent = title;
    reset.disabled = checked === 0;
  }
  panel.addEventListener('arrivalupdate', render);
  reset.addEventListener('click', controller.reset);
  render();
  panel.dataset.ready = 'true';
  panel.hidden = false;
}
