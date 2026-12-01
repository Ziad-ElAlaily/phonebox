const KEY = 'phonebox.legacy.performance';
export const MODES = Object.freeze({
  eco: Object.freeze({ pollMultiplier: 2, animation: 'off', redrawMs: 1000 }),
  balanced: Object.freeze({ pollMultiplier: 1, animation: 'reduced', redrawMs: 500 }),
  performance: Object.freeze({ pollMultiplier: 0.75, animation: 'reduced', redrawMs: 250 }),
});
const valid = (name) => Object.prototype.hasOwnProperty.call(MODES, name);

export function performanceSettings(win) {
  let name = 'balanced';
  try {
    const stored = win.localStorage.getItem(KEY);
    if (valid(stored)) name = stored;
  } catch (_) { /* Storage may be disabled in a preview. */ }

  function apply() {
    win.document.documentElement.setAttribute('data-legacy-performance', name);
  }

  apply();
  return {
    getMode: () => name,
    current: () => MODES[name],
    setMode(next) {
      if (!valid(next)) return false;
      name = next;
      apply();
      try { win.localStorage.setItem(KEY, name); } catch (_) {}
      return true;
    },
    pollDelay: (delay) => Math.round(delay * MODES[name].pollMultiplier),
  };
}
