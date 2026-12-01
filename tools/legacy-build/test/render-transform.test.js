import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { SOURCE_DIR } from '../lib/config.js';
import { renderTransform, transformMain } from '../src/render/transform.js';
import path from 'node:path';

test('legacy main uses pixel layout, explicit polling and transform navigation', async () => {
  const original = await readFile(path.join(SOURCE_DIR, 'main.js'), 'utf8');
  const transformed = transformMain(original);
  assert.match(transformed, /legacy\.configureGrid\(/);
  assert.match(transformed, /legacy\.mountWidget\(/);
  assert.match(transformed, /legacyPager\.go\(/);
  assert.match(transformed, /legacy\.pollEvery\(loadWeather,/);
  assert.match(transformed, /setTimeout\(poll, legacy\.performance\.pollDelay\(1000\)\)/);
  assert.match(transformed, /setInterval\(tickApproval, 1000\)/);
  assert.doesNotMatch(transformed, /pager\.(?:scrollLeft|scrollTo)|scrollSnapType|swipeTracking/);
});

test('legacy appearance and smart stack share renderer hooks', async () => {
  const plugin = renderTransform();
  for (const [relative, hook] of [['appearance.js', 'widgetAppearance'], ['widgets/stack.js', 'mountWidget']]) {
    const file = path.join(SOURCE_DIR, relative);
    const { code } = plugin.transform(await readFile(file, 'utf8'), file);
    assert.match(code, new RegExp(hook + '\\('));
  }
});

test('the virtual CSS module contains theme variables and widget size declarations', async () => {
  const plugin = renderTransform();
  const watched = [];
  const code = plugin.load.call({ addWatchFile: (file) => watched.push(path.basename(file)) }, plugin.resolveId('phonebox:legacy-css'));
  const { rules, themes } = await import('data:text/javascript,' + encodeURIComponent(code));
  assert.deepEqual(watched, ['style.css', 'controls.css', 'appearance.css']);
  assert.equal(themes.midnight['--bg'], '#060a17');
  assert.ok(rules.some(({ decls }) => decls.some(([prop, value]) => prop === 'font-size' && value.includes('cqh'))));
});
