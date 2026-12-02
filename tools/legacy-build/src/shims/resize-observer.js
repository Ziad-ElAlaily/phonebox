// ResizeObserver (Chromium 64) by measuring: on window resize and on a slow timer while something is observed.
// Widgets use it to fit text and canvases to their box; in the legacy layout boxes only change on a resize or a
// relayout, so a slow poll is enough and costs little on an old tablet.
const POLL_MS = 1000;

const observers = new Set();
let timer = 0;

function sizeOf(el) {
  return { width: el.clientWidth, height: el.clientHeight };
}

function contentRect(size) {
  return { x: 0, y: 0, top: 0, left: 0, width: size.width, height: size.height, right: size.width, bottom: size.height };
}

function checkAll() {
  Array.from(observers).forEach((observer) => observer.check());
}

function schedule() {
  const active = observers.size > 0;
  if (active && !timer) timer = setInterval(checkAll, POLL_MS);
  if (!active && timer) { clearInterval(timer); timer = 0; }
}

class LegacyResizeObserver {
  constructor(callback) {
    this.callback = callback;
    this.targets = []; // { el, size }
  }

  observe(el) {
    if (this.targets.some((t) => t.el === el)) return;
    // the first check reports the current size, as a real observer does right after observe()
    this.targets.push({ el, size: null });
    observers.add(this);
    schedule();
    setTimeout(() => this.check(), 0);
  }

  unobserve(el) {
    this.targets = this.targets.filter((t) => t.el !== el);
    if (!this.targets.length) this.disconnect();
  }

  disconnect() {
    this.targets = [];
    observers.delete(this);
    schedule();
  }

  check() {
    const entries = [];
    this.targets.forEach((t) => {
      const size = sizeOf(t.el);
      if (t.size && t.size.width === size.width && t.size.height === size.height) return;
      t.size = size;
      entries.push({ target: t.el, contentRect: contentRect(size), borderBoxSize: [{ inlineSize: size.width, blockSize: size.height }], contentBoxSize: [{ inlineSize: size.width, blockSize: size.height }] });
    });
    if (entries.length) this.callback(entries, this);
  }
}

if (typeof window.ResizeObserver !== 'function') {
  window.ResizeObserver = LegacyResizeObserver;
  window.addEventListener('resize', checkAll);
}
