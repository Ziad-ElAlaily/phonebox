import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { pixelBox, pagePadding } from '../src/render/layout.js';
import { resolveSize, resolveVariables } from '../src/render/css-values.js';
import { performanceSettings } from '../src/render/performance.js';

// The upstream panel is loaded as browser ESM and has no Node package boundary.
const gridSource = await readFile(new URL('../../../android/app/src/main/assets/www/grid.js', import.meta.url), 'utf8');
const { designGrid, placeWidget, portraitLayout, uprightPlace } = await import('data:text/javascript,' + encodeURIComponent(gridSource));

test('landscape defaults fill the original 1280 × 800 content rectangle', () => {
  const pad = pagePadding({}, {});
  const metrics = { ...designGrid(1280, 800), width: 1280 - 2 * pad.side, height: 800 - pad.top - pad.bottom, gap: 8 };
  const left = pixelBox({ x: 0, y: 0, w: 6, h: 6 }, metrics);
  const right = pixelBox({ x: 6, y: 0, w: 6, h: 6 }, metrics);
  assert.deepEqual(left, { left: 0, top: 0, width: 622, height: 773 });
  assert.deepEqual(right, { left: 630, top: 0, width: 622, height: 773 });
});

test('tablet rows clip widgets and keep a seamless surface flush with the edge', () => {
  const { rows, cols } = designGrid(1280, 800, { tabletRows: true });
  assert.equal(rows, 8);
  const at = placeWidget({ x: 8, y: 7, w: 8, h: 4 }, cols, rows);
  assert.deepEqual(at, { x: 8, y: 7, w: 4, h: 1 });
  assert.equal(placeWidget({ y: 8 }, cols, rows), null);
  assert.deepEqual(pixelBox(at, { width: 1200, height: 720, cols, rows, gap: 0 }), {
    left: 800, top: 630, width: 400, height: 90,
  });
});

test('upright auto packing preserves widget area and explicit positions are bounded', () => {
  const widget = { x: 0, y: 0, w: 12, h: 4 };
  assert.deepEqual(portraitLayout([widget]).pos.get(widget), { x: 0, y: 0, w: 6, h: 8 });
  assert.deepEqual(uprightPlace({ upright: { x: 8, y: 12, w: 2, h: 3 } }), { x: 4, y: 9, w: 2, h: 3 });
  assert.deepEqual(pagePadding({ pagePadding: 3 }, { docked: true, top: true }), { side: 3, top: 3, bottom: 17 });
});

test('theme variables and box-relative sizes become plain CSS values', () => {
  assert.equal(resolveVariables('var(--unknown, var(--text, #fff))', { '--text': '#ddd' }), '#ddd');
  assert.equal(resolveVariables('var(--accent, #fff)', { '--accent': 'rgb(45, 212, 191)' }), 'rgb(45, 212, 191)');
  assert.equal(resolveSize('clamp(10px, 20cqmin, 40px)', { width: 120, height: 150 }, { width: 1280, height: 800 }), '24px');
});

test('performance mode defaults to Balanced and persists valid changes', () => {
  const attributes = {};
  const storage = new Map();
  const win = {
    document: { documentElement: { setAttribute(name, value) { attributes[name] = value; } } },
    localStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
  };
  const prefs = performanceSettings(win);
  assert.equal(prefs.getMode(), 'balanced');
  assert.equal(prefs.pollDelay(1000), 1000);
  assert.equal(prefs.setMode('invalid'), false);
  assert.equal(prefs.setMode('eco'), true);
  assert.equal(performanceSettings(win).pollDelay(1000), 2000);
  assert.equal(attributes['data-legacy-performance'], 'eco');
});
