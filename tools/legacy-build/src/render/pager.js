const INTERACTIVE = 'input, textarea, select, [contenteditable], .s-list, .vb, .bar, .radio-carousel-track, .ac-dial, .stack-wrap';

export function createPager(element, navigate, settings) {
  let index = 0;
  let gesture = null;
  let lastLayout;

  function draw(offset, animate) {
    const width = element.clientWidth;
    const duration = animate && settings.current().animation !== 'off' ? '180ms' : '0ms';
    for (let i = 0; i < element.children.length; i++) {
      const style = element.children[i].style;
      const transform = 'translate3d(' + ((i - index) * width + offset) + 'px,0,0)';
      style.webkitTransitionDuration = style.transitionDuration = duration;
      style.webkitTransform = style.transform = transform;
    }
  }

  element.addEventListener('touchstart', (event) => {
    gesture = null;
    if (element.children.length < 2 || event.touches.length !== 1 || event.target.closest?.(INTERACTIVE)) return;
    const { clientX: x, clientY: y } = event.touches[0];
    gesture = { x, y, dx: 0, horizontal: false };
  });

  element.addEventListener('touchmove', (event) => {
    if (!gesture) return;
    if (event.touches.length !== 1) { gesture = null; draw(0, true); return; }
    const { clientX, clientY } = event.touches[0];
    const dx = clientX - gesture.x;
    const dy = clientY - gesture.y;
    if (!gesture.horizontal) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { gesture = null; return; }
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      gesture.horizontal = true;
    }
    gesture.dx = dx;
    event.preventDefault();
    const atEdge = dx > 0 ? index === 0 : index === element.children.length - 1;
    const limit = element.clientWidth;
    draw(Math.max(-limit, Math.min(limit, dx)) * (atEdge ? 0.25 : 1), false);
  });

  element.addEventListener('touchend', () => {
    const swipe = gesture;
    gesture = null;
    if (!swipe?.horizontal) return;
    const count = element.children.length;
    if (count && Math.abs(swipe.dx) >= Math.min(90, element.clientWidth * 0.18)) {
      const next = (index + (swipe.dx < 0 ? 1 : -1) + count) % count;
      navigate(next, Math.abs(next - index) > 1);
    } else draw(0, true);
  });

  element.addEventListener('touchcancel', () => {
    if (gesture?.horizontal) draw(0, true);
    gesture = null;
  });

  return {
    go(next, instant, layout) {
      const key = [element.clientWidth, element.clientHeight, element.firstChild];
      if (instant || !lastLayout || key.some((part, i) => part !== lastLayout[i])) {
        layout();
        lastLayout = key;
      }
      index = next;
      draw(0, !instant);
    },
    page: () => index,
  };
}
