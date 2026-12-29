import { ref, watch } from 'vue';
import { theme } from './appearance.js';

// 仅在指定区域响应单指横滑。保留系统边缘手势、表单操作、捏合缩放和纵向滚动。
export function useHorizontalSwipe(target, advance) {
  watch(target, (element, _, cleanup) => {
    if (!element) return;
    let gesture;
    function start(event) {
      gesture = null;
      if (event.touches.length !== 1 || event.target.closest('select,input,.plan-jump')) return;
      const touch = event.touches[0];
      if (touch.clientX <= 24 || touch.clientX >= innerWidth - 24) return;
      gesture = { x: touch.clientX, y: touch.clientY, at: event.timeStamp };
    }
    function track(event) {
      if (!gesture) return;
      const point = event.touches[0];
      if (event.touches.length !== 1 || Math.abs(point.clientY - gesture.y) > 35) {
        gesture = null;
        return;
      }
      if (Math.abs(point.clientX - (gesture.lastX ?? gesture.x)) >= 8) {
        if (event.timeStamp - (gesture.last ?? gesture.at) > 480) gesture.paused = true;
        gesture.last = event.timeStamp;
        gesture.lastX = point.clientX;
      }
    }
    function end(event) {
      const origin = gesture;
      gesture = null;
      if (!origin || event.touches.length || !event.changedTouches.length) return;
      const dx = event.changedTouches[0].clientX - origin.x;
      const dy = event.changedTouches[0].clientY - origin.y;
      if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 2.2) return;
      const duration = event.timeStamp - origin.at;
      // 慢速横滑仍然有效。长按后起拖、移动后停留、短距离试探都不翻页。
      if (duration > 850) {
        const deliberate = theme.value === 'endfield' && !origin.paused && Math.abs(dx) >= 90 &&
          origin.last != null && event.timeStamp - origin.last <= 320;
        if (!deliberate) return;
      }
      advance(dx > 0 ? -1 : 1);
    }
    const events = {
      touchstart: start, touchmove: track, touchend: end, touchcancel: () => { gesture = null; },
    };
    for (const [name, handler] of Object.entries(events)) element.addEventListener(name, handler, { passive: true });
    cleanup(() => {
      for (const [name, handler] of Object.entries(events)) element.removeEventListener(name, handler);
    });
  }, { flush: 'post' });
}

// 复用原按钮的事件、动效和无障碍状态，不额外写入浏览器历史。
export function useSwitchSwipe() {
  const strip = ref(null);
  function step(direction, keyboard = false) {
    const current = strip.value?.querySelector('button[aria-pressed=true]');
    const next = direction > 0 ? current?.nextElementSibling : current?.previousElementSibling;
    if (!next?.matches('button:enabled')) return;
    if (keyboard) next.focus({ preventScroll: true });
    next.click();
  }
  useHorizontalSwipe(strip, step);
  function keys(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : 1, true);
  }
  return { strip, keys };
}
