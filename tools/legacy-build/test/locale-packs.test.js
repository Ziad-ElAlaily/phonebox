import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import {
  FALLBACK_LANGUAGE, LANGUAGE_LIST_SCRIPT, LEGACY_SRC_DIR, LOCALE_PACK_FILE, LOCALE_PACK_GLOBAL, LOCALE_SCRIPTS,
  SOURCE_DIR, localePackFile,
} from '../lib/config.js';
import { findLanguageKeyedLiterals, localePacks, readLanguageCodes } from '../lib/locale-packs.js';

const codes = await readLanguageCodes(path.join(SOURCE_DIR, LANGUAGE_LIST_SCRIPT));
const localeFiles = LOCALE_SCRIPTS.map(name => path.join(SOURCE_DIR, name));
const originals = await Promise.all(localeFiles.map(file => readFile(file, 'utf8')));
const loaderSource = await readFile(path.join(LEGACY_SRC_DIR, 'locale-loader.js'), 'utf8');

/** Runs the plugin's hooks the way Rollup does, returning the rewritten sources and the emitted packs by language. */
function runPlugin(files, sources) {
  const plugin = localePacks({ files, codes, fallback: FALLBACK_LANGUAGE, globalName: LOCALE_PACK_GLOBAL, fileName: localePackFile });
  const packs = new Map();
  const context = {
    error(message) { throw new Error(message); },
    emitFile(asset) { packs.set(asset.fileName, asset.source); },
  };
  plugin.buildStart.call(context);
  const code = sources.map((source, index) => plugin.transform.call(context, source, files[index])?.code ?? source);
  plugin.generateBundle.call(context);
  return { plugin, context, code, packs };
}

/** Evaluates scripts in order in a fresh page-like context and returns it. */
function runScripts(scripts, { languages = ['en-US'], stored = null } = {}) {
  const storage = new Map(stored == null ? [] : [['pb-lang', stored]]);
  const context = vm.createContext({
    navigator: { languages, language: languages[0] },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) },
  });
  context.window = context;
  for (const script of scripts) vm.runInContext(script, context);
  return context;
}

const translations = context => JSON.parse(JSON.stringify({
  strings: context.PhoneBoxI18n.STRINGS, catalog: context.PhoneBoxI18n.CATALOG, panel: context.PhoneBoxI18n.PANEL,
}));
const pick = (all, language) => Object.fromEntries(Object.entries(all).map(([table, byLanguage]) => [table, byLanguage[language]]));

const reference = translations(runScripts(originals));
const built = runPlugin(localeFiles, originals);

test('rewritten locale scripts keep English and leave no translations behind', () => {
  for (const code of built.code) assert.deepEqual(findLanguageKeyedLiterals(code, codes, FALLBACK_LANGUAGE), []);
  assert.deepEqual(pick(translations(runScripts(built.code)), 'en'), pick(reference, 'en'));
  assert.deepEqual([...built.packs.keys()].sort(), codes.filter(code => code !== FALLBACK_LANGUAGE).map(localePackFile).sort());
});

test('each pack restores its language exactly as the modern panel builds it', () => {
  for (const code of codes.filter(language => language !== FALLBACK_LANGUAGE)) {
    const context = runScripts([built.packs.get(localePackFile(code)), ...built.code]);
    assert.deepEqual(pick(translations(context), code), pick(reference, code), code);
  }
});

test('a missing pack falls back to English text, never blank keys', () => {
  const context = runScripts(built.code, { stored: 'tr' });
  const { t } = context.PhoneBoxI18n;
  assert.equal(context.PhoneBoxI18n.getLang(), 'tr');
  for (const key of Object.keys(reference.strings.en).slice(0, 200)) assert.equal(t(key), reference.strings.en[key], key);
});

test('packs are ES5 scripts, with U+2028 and U+2029 escaped', async () => {
  const { parse } = await import('acorn');
  for (const source of built.packs.values()) {
    parse(source, { ecmaVersion: 5 });
    assert.doesNotMatch(source, /[\u2028\u2029]/);
  }
});

test('translations that are not plain data fail the build', () => {
  const file = path.join(SOURCE_DIR, 'locale-test.js');
  assert.throws(() => runPlugin([file], ['x({ en: { a: "A" }, tr: { a: name } });']), /must be plain data/);
  assert.equal(runPlugin([file], ['x({ id: { a: 1 }, el: { b: 2 } });']).packs.size, 2);
});

test('the loader picks the language i18n.js picks', () => {
  const cases = [
    [null, ['tr-TR']], [null, ['pt-BR', 'en']], [null, ['pt-PT']], [null, ['zh-TW']], [null, ['zh-Hant-HK']],
    [null, ['in-ID']], [null, ['xx', 'de_AT']], [null, ['xx']], [null, []], ['auto', ['ja']], ['ko', ['de']],
    ['PT-br', ['en']], ['bogus', ['fr']],
  ];
  for (const [stored, languages] of cases) {
    const written = [];
    const page = runScripts(originals, { languages, stored });
    page.document = { write: html => written.push(html) };
    page.Storage = function Storage() {};
    vm.runInContext(loaderSource + '\nloadLocalePack(' + JSON.stringify(codes) + ', "en", '
      + JSON.stringify(LOCALE_PACK_FILE) + ');', page);
    const expected = page.PhoneBoxI18n.getLang();
    assert.deepEqual(written, expected === FALLBACK_LANGUAGE ? []
      : ['<script src="' + localePackFile(expected) + '"></script>'], JSON.stringify([stored, languages]));
  }
});

test('the loader reloads once the language preference changes, and only then', () => {
  const reloads = [];
  const storage = new Map([['pb-lang', 'auto']]);
  function Storage() {}
  Storage.prototype.getItem = key => storage.get(key) ?? null;
  Storage.prototype.setItem = (key, value) => storage.set(key, String(value));
  const page = vm.createContext({
    navigator: { languages: ['en-US'] }, document: { write() {} }, Storage, setTimeout: run => run(),
    location: { reload: () => reloads.push(storage.get('pb-lang')) },
  });
  page.window = page;
  page.localStorage = new Storage();
  vm.runInContext(loaderSource + '\nloadLocalePack(' + JSON.stringify(codes) + ', "en", "x");', page);
  page.localStorage.setItem('pb-lang', 'auto');
  page.localStorage.setItem('pb-lang', 'en');
  page.localStorage.setItem('other', 'tr');
  assert.deepEqual(reloads, []);
  page.localStorage.setItem('pb-lang', 'tr');
  assert.deepEqual(reloads, ['tr']);
});
