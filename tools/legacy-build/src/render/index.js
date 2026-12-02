import { pixelBox, pagePadding } from './layout.js';
import { createPager } from './pager.js';
import { performanceSettings } from './performance.js';
import { panelStyles } from './styles.js';
export { legacyDefinition, mountWidget } from '../widgets-compat/registry.js';

export const performance = performanceSettings(window);
const styles = panelStyles(document);
const grids = new WeakMap();
const lastRedraw = new WeakMap();
const pageBarState = () => ({ top: document.body.classList.contains('controls-top'), docked: document.body.classList.contains('pagebar-docked') });

export function configureGrid(grid, cols, rows, appearance) {
  grids.set(grid, { cols, rows, appearance, boxes: new Map() });
}

export function placeBox(grid, box, at, appearance) {
  const data = grids.get(grid);
  data.boxes.set(box, { at, appearance: appearance || data.boxes.get(box)?.appearance || {} });
}

export function reflow(pager) {
  styles.beginWidgets();
  const mode = pageBarState();
  for (const section of pager.children) {
    const grid = section.querySelector('.grid');
    const data = grids.get(grid);
    const pad = pagePadding(data.appearance, mode);
    const box = { width: section.clientWidth, height: section.clientHeight };
    const metrics = {
      ...data,
      width: Math.max(0, box.width - pad.side * 2),
      height: Math.max(0, box.height - pad.top - pad.bottom),
      gap: data.appearance.gap ?? 8,
    };
    grid.style.left = pad.side + 'px';
    grid.style.top = pad.top + 'px';
    grid.style.width = metrics.width + 'px';
    grid.style.height = metrics.height + 'px';

    for (const [element, { at, appearance }] of data.boxes) {
      const geometry = pixelBox(at, metrics);
      for (const [prop, value] of Object.entries(geometry)) element.style[prop] = value + 'px';
      styles.widget(element, geometry, appearance);
    }
  }
  styles.commitWidgets();
}

export function accent(pager, value) {
  document.documentElement.dataset.legacyAccent = value;
  if (styles.theme()) reflow(pager);
}

export const themeValue = styles.value;
export const initPager = (element, navigate) => createPager(element, navigate, performance);

export function widgetAppearance(element, appearance, fonts) {
  for (const [key, value] of [['borderRadius', appearance.radius], ['padding', appearance.padding]]) {
    if (value != null) element.style[key] = value + 'px';
  }
  if (appearance.font && fonts[appearance.font]) {
    element.style.fontFamily = fonts[appearance.font];
    element.classList.add('has-widget-font');
  }
  for (const key of ['border', 'shadow', 'surface']) {
    const value = key === 'surface' ? appearance.style : appearance[key];
    if (value != null) element.setAttribute('data-widget-' + key, String(value));
  }
}

export function redraw(instance, kind) {
  if (kind !== 'fast') return true;
  const now = Date.now();
  if (now - (lastRedraw.get(instance) || 0) < performance.current().redrawMs) return false;
  lastRedraw.set(instance, now);
  return true;
}

export function pollEvery(callback, delay) {
  const repeat = () => {
    try { callback(); }
    finally { setTimeout(repeat, performance.pollDelay(delay)); }
  };
  setTimeout(repeat, performance.pollDelay(delay));
}

const legacy = window.PhoneBoxLegacy || (window.PhoneBoxLegacy = {});
legacy.performance = performance;

const overviewHeader = document.querySelector('#overview .ov-head');
if (overviewHeader) {
  const select = document.createElement('select');
  select.className = 'ov-pc legacy-performance';
  select.setAttribute('aria-label', 'Panel performance');
  for (const name of ['eco', 'balanced', 'performance']) {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name[0].toUpperCase() + name.slice(1);
    select.appendChild(option);
  }
  select.value = performance.getMode();
  select.addEventListener('change', () => performance.setMode(select.value));
  overviewHeader.appendChild(select);
}
