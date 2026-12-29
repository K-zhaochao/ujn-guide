import { shallowRef } from 'vue';
import { enhance } from './runtime.js';
import ScoreResults from './components/ScoreResults.vue';
import CourseEditor from './components/CourseEditor.vue';

function connect(root) {
  if (!root.isConnected) return false;
  const api = root.ujnScoring;
  const aside = root.querySelector('#zc-result');
  const view = root.querySelector('[data-zc-view]');
  if (!api?.snapshot || !aside || !view || api.publish) return false;

  // 原表单一旦开始工作，就只消费其校验后的快照；成绩单、手填和表格导入使用同一个入口。
  const state = shallowRef(api.snapshot);
  const jump = document.createElement('div');
  jump.className = 'zc-next';
  view.before(jump);
  const source = { root, aside, api, state, jump };
  if (enhance(aside, ScoreResults, { source })) api.publish = value => { state.value = value; };
  else jump.remove();

  const editor = root.querySelector('[data-zc-courses]')?.parentElement;
  if (editor && !editor.contains(document.activeElement) &&
      ![...editor.querySelectorAll('input')].some(input => input.value || input.validity.badInput)) {
    const help = editor.querySelector('.zc-help')?.textContent;
    const rows = [...editor.querySelectorAll('[data-zc-course]')].length;
    const gpa = root.querySelector('#zc-gpa');
    if (help && gpa) enhance(editor, CourseEditor, { api, help, rows, gpa });
  }
  return Boolean(api.publish);
}

export function attach(root) {
  if (root.ujnScoring) return connect(root);
  root.addEventListener('ujn-scoring-ready', () => connect(root), { once: true });
  return true;
}
