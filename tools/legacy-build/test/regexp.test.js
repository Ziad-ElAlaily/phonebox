import assert from 'node:assert/strict';
import { test } from 'node:test';
import { transformSync } from '@babel/core';
import { findUnsupportedRegExps } from '../lib/regexp-check.js';
import { legacyRegExpPlugin } from '../lib/regexp-transform.js';

const lower = code => transformSync(code, { babelrc: false, configFile: false, parserOpts: { allowReturnOutsideFunction: true },
  plugins: [legacyRegExpPlugin] }).code;

/** Builds the lowered regex the way the bundle would, with `keys` standing in for the run-time part. */
const lowerEmojiPattern = keys => new Function('KEYS', lower(
  `return new RegExp('(' + KEYS.join('|') + ')\\uFE0F?(?![\\\\u{1F3FB}-\\\\u{1F3FF}\\\\u200D\\\\p{M}])', 'gu');`))(keys);

test('the panel emoji pattern lowers to an ES5 regex that matches like the original', () => {
  const keys = ['🏠', '☀', '👍', '❄'];
  const original = new RegExp('(' + keys.join('|') + ')\\uFE0F?(?![\\u{1F3FB}-\\u{1F3FF}\\u200D\\p{M}])', 'gu');
  const lowered = lowerEmojiPattern(keys);
  assert.equal(lowered.flags, 'g');
  assert.deepEqual(findUnsupportedRegExps('/' + lowered.source + '/' + lowered.flags), []);
  for (const text of ['a 🏠 b', '☀️ hot', '👍🏽', '👍‍', '❄́', '🏠☀️👍', 'plain', '\uD83C']) {
    assert.deepEqual([...text.matchAll(lowered)].map(m => [m.index, m[0], m[1]]),
      [...text.matchAll(original)].map(m => [m.index, m[0], m[1]]), JSON.stringify(text));
  }
});

test('template literal patterns with dotAll are lowered too', () => {
  const code = lower('const re = new RegExp(`^${x}.\\\\u{1F600}$`, "su");');
  assert.doesNotMatch(code, /"su"\)|\\u\{/);
  assert.match(code, /String\(x\)/);
  const re = new Function('x', code + 'return re;')('a');
  assert.equal(re.flags, '');
  assert.ok(re.test('a\n😀'));
});

test('calls the build cannot lower safely fail the build', () => {
  assert.throws(() => lower('new RegExp("[" + x + "]", "u");'), /character class/);
  assert.throws(() => lower('new RegExp(x, "u");'), /string pattern/);
});

test('calls without u or s, and a local RegExp binding, are left alone', () => {
  for (const code of ['new RegExp("a" + x, "gi");', 'function f(RegExp) { return new RegExp("a", "u"); }']) {
    assert.equal(lower(code).replace(/\s+/g, ''), code.replace(/\s+/g, ''));
  }
});

test('the checker reports flags and syntax Chromium 30 lacks', () => {
  assert.equal(findUnsupportedRegExps('/a/u; /a/s; /a/y; new RegExp("a", "gu"); RegExp("a", "y"); window.RegExp("a", "s");').length, 6);
  assert.equal(findUnsupportedRegExps('/(?<=a)b/; new RegExp("(?<n>a)"); RegExp("(?<=a)b");').length, 3);
  assert.deepEqual(findUnsupportedRegExps('/a/gim; new RegExp("a" + x, "u" + y); new RegExp(p, f); $RegExp("a", "y");'), []);
});
