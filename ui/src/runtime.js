import { createApp, h, onMounted, onUnmounted } from 'vue';
import { ElConfigProvider } from 'element-plus';
import zhCN from 'element-plus/es/locale/lang/zh-cn.mjs';

// Material 即时导航替换正文、标签和页脚，页头与弹窗则可能跨页复用。
const mounted = new Map();
let sequence = 0;

export function releaseDetached() {
  for (const host of mounted.keys()) if (!host.isConnected) release(host);
}

export function release(host) {
  const app = mounted.get(host);
  if (!app) return;
  mounted.delete(host);
  app.unmount();
  host.removeAttribute('data-v-app');
  delete host.dataset.campusComponent;
}

export function enhance(host, component, props = {}, { replace = false } = {}) {
  if (!host?.isConnected) return false;
  if (mounted.has(host)) return true;
  const original = [...host.childNodes];
  // WebKit 会在清空已有网格和插入第一个图标之间结算一次尺寸。
  // 对没有外部引用的导航容器，在脱离文档的同名节点上完成第一次渲染再一次替换。
  const container = replace ? host.cloneNode(false) : host;
  const previousFocus = original.findIndex(node => node.contains(document.activeElement));
  const app = createApp({
    render: () => h(ElConfigProvider, { locale: zhCN, button: { autoInsertSpace: false } },
      () => h(component, props)),
  });
  app.config.idPrefix = 'campus-' + ++sequence;
  app.config.throwUnhandledErrorInProduction = true;
  try {
    app.mount(container);
    mounted.set(container, app);
    container.dataset.campusComponent = component.name || component.__name;
    if (replace) host.replaceWith(container);
    if (previousFocus >= 0 && document.activeElement === document.body) {
      const target = container.childNodes[previousFocus];
      if (target?.matches?.('button,a,input')) target.focus({ preventScroll: true });
    }
    return true;
  } catch (error) {
    // 保留原节点、链接和已绑定的监听器，不用 innerHTML 重建或编译用户内容。
    if (container.__vue_app__) app.unmount();
    mounted.delete(container);
    if (replace && container.isConnected) container.replaceWith(host);
    if (!replace) {
      host.replaceChildren(...original);
      host.removeAttribute('data-v-app');
      delete host.dataset.campusComponent;
    }
    console.warn('保留静态页面控件', error);
    return false;
  }
}

export function listen(target, event, handler, options) {
  onMounted(() => target.addEventListener(event, handler, options));
  onUnmounted(() => target.removeEventListener(event, handler, options));
}

export function linkData(scope, selector) {
  return Array.from(scope.querySelectorAll(selector), link => ({
    href: link.href,
    text: link.textContent.trim(),
    className: link.className,
    current: link.getAttribute('aria-current'),
    active: link.parentElement.classList.contains('md-tabs__item--active'),
    icon: link.querySelector('use')?.getAttribute('xlink:href'),
  }));
}

export const rootURL = () => new URL(window.UJN_SITE_ROOT || '/', location.origin);
export const siteURL = path => new URL(path, rootURL()).href;
export const normalize = value => value.normalize('NFKC').trim().toLowerCase();
