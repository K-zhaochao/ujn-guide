import { enhance } from './runtime.js';

function searchMeta(scope, type) {
  const input = scope.querySelector('input');
  const options = scope.querySelector('.ujn-finder__picks, .shelf-chips');
  return {
    type, placeholder: input.placeholder, max: input.maxLength, label: input.getAttribute('aria-label'),
    category: options.getAttribute('aria-label'),
    chips: [...options.querySelectorAll('button')].map(button => button.textContent.trim()),
  };
}

export async function programs(node, module) {
  const { default: ProgramFinder } = await import('./components/ProgramFinder.vue');
  if (!node.isConnected) return false;
  const meta = searchMeta(node, 'program');
  await module.mount(node, api => enhance(node, ProgramFinder, { api, meta }));
  return true;
}

export async function reference(node, module) {
  const { default: ReferenceFilter } = await import('./components/ReferenceFilter.vue');
  if (!node.isConnected) return false;
  const shelves = node.hasAttribute('data-ujn-shelves');
  const controls = node.querySelector(shelves ? '[data-shelf-controls]' : '[data-transfer-controls]');
  const meta = searchMeta(controls, shelves ? 'shelf' : 'transfer');
  module.mount(node, api => {
    if (!shelves) return enhance(controls, ReferenceFilter, { api, meta });
    // 楼层表、空结果说明及其加粗的索书号示例继续使用 Markdown 的原始节点。
    const search = controls.querySelector('.shelf-search');
    const chips = controls.querySelector('.shelf-chips');
    const host = document.createElement('div');
    if (!search || !chips) return false;
    controls.prepend(host);
    if (enhance(host, ReferenceFilter, { api, meta })) {
      search.remove();
      chips.remove();
      return true;
    }
    host.remove();
    return false;
  });
  return true;
}
