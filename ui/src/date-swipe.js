import { watch } from 'vue';
import { theme } from './appearance.js';

// 单指在日期区内横滑。保留系统边缘手势、表单操作、捏合缩放和纵向滚动。
// 周历、月历和日程复用同一套阈值，方向交给各自的日期逻辑处理。
export function useDateSwipe(target, advance) {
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
