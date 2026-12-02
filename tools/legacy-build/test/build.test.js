import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { parse } from 'acorn';
import postcss from 'postcss';
import {
  FALLBACK_LANGUAGE, LANGUAGE_LIST_SCRIPT, OUTPUT_DIR, OUT_SCRIPT, OUT_STYLE, SOURCE_DIR, localePackFile,
} from '../lib/config.js';
import { findLanguageKeyedLiterals, readLanguageCodes } from '../lib/locale-packs.js';
import { findUnsupportedRegExps } from '../lib/regexp-check.js';

const script = await readFile(path.join(OUTPUT_DIR, OUT_SCRIPT), 'utf8');
const html = await readFile(path.join(OUTPUT_DIR, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];

test('panel bundle and independent boot handler parse as ES5 classic scripts', () => {
  assert.deepEqual(scripts.filter(([, attributes]) => /\bsrc=/.test(attributes)).map(([, attributes]) => attributes.trim()), [
    'src="' + OUT_SCRIPT + '"',
  ]);
  assert.doesNotMatch(html, /<script[^>]+type=["']module|rel=["']modulepreload/i);
  parse(script, { ecmaVersion: 5 });
  for (const [, , inlineScript] of scripts) parse(inlineScript, { ecmaVersion: 5 });
});

test('bundle builds no regular expression with flags or syntax Chromium 30 lacks', () => {
  assert.deepEqual(findUnsupportedRegExps(script), []);
});

test('translations other than English ship as one ES5 pack per language, loaded before the bundle', async () => {
  const codes = await readLanguageCodes(path.join(SOURCE_DIR, LANGUAGE_LIST_SCRIPT));
  assert.deepEqual(findLanguageKeyedLiterals(script, codes, FALLBACK_LANGUAGE), []);
  const packs = (await readdir(OUTPUT_DIR)).filter(name => /^locale\..+\.js$/.test(name)).sort();
  assert.deepEqual(packs, codes.filter(code => code !== FALLBACK_LANGUAGE).map(localePackFile).sort());
  for (const pack of packs) parse(await readFile(path.join(OUTPUT_DIR, pack), 'utf8'), { ecmaVersion: 5 });
  const loader = html.indexOf('loadLocalePack(');
  assert.ok(loader >= 0 && loader < html.indexOf('src="' + OUT_SCRIPT + '"'));
});

test('generated HTML identifies Legacy and blocks frames and objects before scripts load', () => {
  const policy = html.indexOf(`<meta http-equiv="Content-Security-Policy" content="frame-src 'none'; object-src 'none'">`);
  assert.ok(policy >= 0 && policy < html.indexOf('<script'));
  assert.match(html, /<title>PhoneBox Legacy<\/title>/);
  assert.doesNotMatch(html, /<meta name="viewport"[^>]*viewport-fit/);
});

test('emitted stylesheet has static declarations and no unresolved custom properties', async () => {
  const stylesheet = postcss.parse(await readFile(path.join(OUTPUT_DIR, OUT_STYLE), 'utf8'));
  let declarations = 0;
  stylesheet.walkDecls(declaration => {
    declarations++;
    assert.ok(!declaration.prop.startsWith('--'), declaration.prop);
    assert.doesNotMatch(declaration.value, /\bvar\(/);
  });
  assert.ok(declarations > 0);
});

test('bundle contains no direct entry points to unshimmed platform APIs', () => {
  const forbidden = new Set(['BroadcastChannel', 'EventSource', 'OffscreenCanvas', 'SharedWorker', 'WebTransport']);
  const pending = [parse(script, { ecmaVersion: 5 })];
  while (pending.length) {
    const node = pending.pop();
    if (node.type === 'NewExpression' || node.type === 'CallExpression') {
      const callee = node.callee;
      const name = callee.type === 'Identifier' ? callee.name : callee.property?.name ?? callee.property?.value;
      assert.ok(!forbidden.has(name), 'Unshimmed platform call: ' + name);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) pending.push(...value.filter(item => item?.type));
      else if (value?.type) pending.push(value);
    }
  }
});
