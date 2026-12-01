import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { compatibility, legacyDefinition, mountWidget } from '../src/widgets-compat/registry.js';

const panel = new URL('../../../android/app/src/main/assets/www/', import.meta.url);

test('every panel widget registration has a compatibility entry', async () => {
  const widgets = await readdir(new URL('widgets/', panel));
  const files = ['registry.js', ...widgets.filter((name) => name.endsWith('.js')).map((name) => 'widgets/' + name)];
  const sources = await Promise.all(files.map((name) => readFile(new URL(name, panel), 'utf8')));
  const registered = new Set();
  for (const source of sources) {
    for (const match of source.matchAll(/\bW(?:\.(\w+)|\[['"]([\w-]+)['"]\])\s*=(?!=)/g)) {
      registered.add(match[1] || match[2]);
    }
  }
  const controls = sources[files.indexOf('widgets/controls.js')];
  const deckList = controls.match(/for \(const \[type, title, mode\] of \[([\s\S]*?)\]\) registerDeckWidget/)[1];
  const groups = controls.match(/const groups = \{([\s\S]*?)\n\};/)[1];
  for (const match of deckList.matchAll(/\[\s*'([\w-]+)'/g)) registered.add(match[1]);
  for (const match of groups.matchAll(/(?:^|\n|,\s*)\s*(?:'([\w-]+)'|(\w+)):\s*\[/g)) registered.add(match[1] || match[2]);
  for (const match of controls.matchAll(/\bintegrationWidget\('([\w-]+)'/g)) registered.add(match[1]);

  assert.ok(registered.size > 100);
  assert.deepEqual([...registered].filter((id) => !compatibility[id]).sort(), []);
});

test('blocked, unknown and failed widgets leave a placeholder and no polling needs', () => {
  let message;
  const box = {
    ownerDocument: { createElement: () => ({}) },
    appendChild: (node) => { message = node; },
  };
  const forbidden = { create() { assert.fail('blocked widget mounted'); } };
  for (const type of ['html', 'hadash', 'web', 'browser', 'camera', 'unknown']) {
    const definition = legacyDefinition(type, forbidden);
    assert.deepEqual(definition.needs, []);
    mountWidget(definition, box, { w: { type } });
    assert.equal(message.className, 'legacy-widget-placeholder');
    assert.match(message.textContent, new RegExp('^' + type + ':'));
  }
  const failed = legacyDefinition('clock', { create() { throw new Error('test mount failure'); } });
  assert.deepEqual(mountWidget(failed, box, { w: { type: 'clock' } }).needs, []);
  assert.match(message.textContent, /could not start/);
});
