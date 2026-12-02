// Moves translations out of the legacy bundle into one script per language, so Chromium 30 only parses the language
// in use. Every object literal keyed by language codes ({ en: {…}, tr: {…} }) in the locale scripts keeps its English
// entry and takes the active language's entry from the pack loaded before the bundle (src/locale-loader.js).
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'acorn';

/** Reads the language codes from the `LANGUAGES` list (`[{ code: 'en', … }, …]`) declared in `file`. */
export async function readLanguageCodes(file) {
  const codes = [];
  walk(parse(await readFile(file, 'utf8'), { ecmaVersion: 'latest' }), node => {
    if (node.type !== 'VariableDeclarator' || node.id.name !== 'LANGUAGES') return;
    walk(node.init, entry => {
      if (entry.type !== 'ObjectExpression') return;
      const code = entry.properties.find(property => propertyKey(property) === 'code');
      if (code && typeof code.value.value === 'string') codes.push(code.value.value);
    });
  });
  if (!codes.length) throw new Error('No LANGUAGES list with language codes in ' + file);
  return codes;
}

/**
 * Whether `node` is an object literal of translations: every property a plain `code: { … }` entry for a known language,
 * at least one of them not the fallback.
 */
export function isLanguageKeyed(node, codes, fallback) {
  if (node.type !== 'ObjectExpression' || !node.properties.length) return false;
  const keys = node.properties.map(property => property.type === 'Property' && !property.shorthand
    && property.kind === 'init' && property.value.type === 'ObjectExpression' ? propertyKey(property) : undefined);
  return keys.every(key => codes.includes(key)) && keys.some(key => key !== fallback);
}

/** Lists the language-keyed literals left in a script, as "offset: keys" lines. */
export function findLanguageKeyedLiterals(code, codes, fallback) {
  const found = [];
  walk(parse(code, { ecmaVersion: 'latest' }), node => {
    if (isLanguageKeyed(node, codes, fallback)) found.push(node.start + ': ' + node.properties.map(propertyKey).join(','));
  });
  return found;
}

/**
 * Rollup plugin. Rewrites the language-keyed literals in `files`, emits `fileName(code)` for each language as an asset,
 * and fails the build if any such literal reaches the bundle.
 *
 * @param {{ files: string[], codes: string[], fallback: string, globalName: string, fileName: (code: string) => string }} options
 */
export function localePacks({ files, codes, fallback, globalName, fileName }) {
  const sources = new Set(files.map(file => path.normalize(file)));
  const packs = new Map();
  return {
    name: 'phonebox-legacy-locale-packs',
    buildStart() { packs.clear(); },
    transform(code, id) {
      if (!sources.has(path.normalize(id))) return null;
      const replacements = [];
      walk(parse(code, { ecmaVersion: 'latest' }), node => {
        if (!isLanguageKeyed(node, codes, fallback)) return;
        const slot = path.basename(id) + ':' + replacements.length;
        const kept = [];
        for (const property of node.properties) {
          const language = propertyKey(property);
          if (language === fallback) {
            kept.push(code.slice(property.start, property.end));
            continue;
          }
          let value;
          try {
            value = staticValue(property.value);
          } catch (error) {
            this.error(language + ' translations at offset ' + property.start + ' must be plain data: ' + error.message);
          }
          if (!packs.has(language)) packs.set(language, {});
          packs.get(language)[slot] = { [language]: value };
        }
        replacements.push([node.start, node.end, 'Object.assign({' + kept.join(', ') + '}, (window.' + globalName
          + ' || {})[' + JSON.stringify(slot) + '])']);
        return false;
      });
      if (!replacements.length) return null;
      let result = '';
      let at = 0;
      for (const [start, end, text] of replacements.sort(([a], [b]) => a - b)) {
        result += code.slice(at, start) + text;
        at = end;
      }
      return { code: result + code.slice(at), map: null };
    },
    renderChunk(code) {
      const left = findLanguageKeyedLiterals(code, codes, fallback);
      if (left.length) this.error('Translations left in the bundle (move them to language packs):\n' + left.join('\n'));
      return null;
    },
    generateBundle() {
      for (const [language, slots] of packs) {
        this.emitFile({ type: 'asset', fileName: fileName(language), source: packScript(globalName, slots) });
      }
    },
  };
}

/** A pack as an ES5 script. JSON is valid ES5 except for U+2028/U+2029 in strings, which ES5 reads as line breaks. */
function packScript(globalName, slots) {
  return 'window.' + globalName + ' = ' + JSON.stringify(slots).replace(/[\u2028\u2029]/g,
    char => '\\u' + char.charCodeAt(0).toString(16)) + ';\n';
}

/** Evaluates a literal made only of objects, arrays, strings, numbers, booleans and null. */
function staticValue(node) {
  switch (node.type) {
    case 'Literal':
      if (node.regex || typeof node.value === 'bigint') break;
      return node.value;
    case 'TemplateLiteral':
      if (node.expressions.length) break;
      return node.quasis[0].value.cooked;
    case 'UnaryExpression':
      if (node.operator === '-' && node.argument.type === 'Literal' && typeof node.argument.value === 'number') {
        return -node.argument.value;
      }
      break;
    case 'ArrayExpression':
      return node.elements.map(element => {
        if (!element || element.type === 'SpreadElement') throw new Error('holes and spreads are not data');
        return staticValue(element);
      });
    case 'ObjectExpression': {
      const value = {};
      for (const property of node.properties) {
        const key = property.type === 'Property' && property.kind === 'init' && !property.shorthand
          ? propertyKey(property) : undefined;
        if (key === undefined) throw new Error('only plain keys are data');
        value[key] = staticValue(property.value);
      }
      return value;
    }
  }
  throw new Error(node.type + ' at offset ' + node.start + ' is not data');
}

/** A non-computed property's key as a string, or undefined. */
function propertyKey(property) {
  if (property.type !== 'Property' || property.computed) return undefined;
  return property.key.type === 'Identifier' ? property.key.name : String(property.key.value);
}

/** Visits every node depth-first; a visitor returning false skips the node's children. */
function walk(root, visit) {
  const pending = [root];
  while (pending.length) {
    const node = pending.pop();
    if (visit(node) === false) continue;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) pending.push(...value.filter(item => item?.type));
      else if (value?.type) pending.push(value);
    }
  }
}
