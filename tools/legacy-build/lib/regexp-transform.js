// Babel plugin that lowers `new RegExp(pattern, flags)` / `RegExp(pattern, flags)` calls using the `u` or `s` flag to
// ES5 patterns. preset-env only rewrites regex literals; a constructor call passes its flags to the engine at run time,
// and Chromium 30 throws "Invalid flags supplied to RegExp constructor" for `u` and `s`.
import rewritePattern from 'regexpu-core';
import regjsparser from 'regjsparser';

/** Flags this plugin removes by rewriting the pattern. */
const LOWERED_FLAGS = /[us]/;
const REWRITE_OPTIONS = {
  unicodeFlag: 'transform',
  unicodeSetsFlag: 'transform',
  unicodePropertyEscapes: 'transform',
  dotAllFlag: 'transform',
};
/**
 * Stand-ins for the run-time parts of a pattern while the static text is rewritten. Private-use code points have no
 * case folding and no Unicode properties, so the rewrite keeps each one as a single literal atom; an escape of the same
 * code point in the pattern text shows up as a duplicate and fails the build.
 */
const PLACEHOLDER_BASE = 0xF0000;
/** Syntax the source pattern may use under `u`; regexpu-core accepts the same. */
const PARSER_FEATURES = { unicodePropertyEscape: true, namedGroups: true, lookbehind: true };

/**
 * Lowers a pattern built from static text and run-time parts. Each run-time part goes in unchanged, so it must be
 * plain text that means the same with and without `u` (escaped literal text, as the panel builds from emoji keys).
 * A run-time part inside a character class can't be kept apart from the rewrite, so it is rejected.
 *
 * @param {Array<string | object>} parts static strings and opaque run-time parts, in order
 * @param {string} flags the call's flags, containing `u` or `s`
 * @returns {{ parts: Array<string | object>, flags: string }} the ES5 pattern's parts and its flags
 */
export function lowerPattern(parts, flags) {
  const dynamic = parts.filter(part => typeof part !== 'string');
  const placeholders = dynamic.map((_, index) => String.fromCodePoint(PLACEHOLDER_BASE + index));
  const source = parts.map(part => typeof part === 'string' ? part : placeholders[dynamic.indexOf(part)]).join('');
  if (parts.some(part => typeof part === 'string' && placeholders.some(placeholder => part.includes(placeholder)))) {
    throw new Error('Pattern text contains a placeholder code point');
  }
  // A placeholder inside a class would be rewritten with the class, so each must be a lone atom before and after.
  placeholderPositions(regjsparser.parse(source, flags, PARSER_FEATURES), placeholders.length);
  const loweredFlags = flags.replace(/[us]/g, '');
  const lowered = rewritePattern(source, flags, REWRITE_OPTIONS);
  const positions = placeholderPositions(regjsparser.parse(lowered, loweredFlags), placeholders.length);
  const result = [];
  let start = 0;
  for (const [index, [from, to]] of positions.entries()) {
    result.push(lowered.slice(start, from), dynamic[index]);
    start = to;
  }
  result.push(lowered.slice(start));
  return { parts: result.filter(part => part !== ''), flags: loweredFlags };
}

/** Yields each node of a regjsparser tree that is not inside a character class, with the list it sits in. */
function* atomsOutsideClasses(node, siblings = [node]) {
  if (node.type === 'characterClass') return;
  yield [node, siblings];
  for (const child of node.body ?? []) yield* atomsOutsideClasses(child, node.body);
}

/**
 * Finds where each placeholder sits, outside character classes, in a parsed pattern: one astral atom under `u`, a
 * pair of surrogate atoms without it. Throws unless each one is there exactly once.
 */
function placeholderPositions(tree, count) {
  const found = new Map();
  for (const [atom, siblings] of atomsOutsideClasses(tree)) {
    if (atom.type !== 'value') continue;
    const low = siblings[siblings.indexOf(atom) + 1];
    const isPair = atom.codePoint >= 0xD800 && atom.codePoint <= 0xDBFF
      && low?.type === 'value' && low.codePoint >= 0xDC00 && low.codePoint <= 0xDFFF;
    const codePoint = isPair ? String.fromCharCode(atom.codePoint, low.codePoint).codePointAt(0) : atom.codePoint;
    const index = codePoint - PLACEHOLDER_BASE;
    if (index < 0 || index >= count) continue;
    if (found.has(index)) throw new Error('A run-time pattern part appears twice');
    found.set(index, [atom.range[0], (isPair ? low : atom).range[1]]);
  }
  if (found.size !== count) throw new Error('A run-time pattern part sits inside a character class');
  return [...found.entries()].sort(([a], [b]) => a - b).map(([, range]) => range);
}

/** The Babel plugin. Runs before preset-env so template literals and constants are still easy to read. */
export function legacyRegExpPlugin({ types: t }) {
  /** Splits a pattern expression into static strings and run-time expressions, or returns null when it isn't a string. */
  function patternParts(path) {
    const value = path.evaluate();
    if (value.confident) return typeof value.value === 'string' ? [value.value] : null;
    if (path.isTemplateLiteral()) {
      return path.node.quasis.flatMap((quasi, index) => index < path.node.expressions.length
        ? [quasi.value.cooked, t.callExpression(t.identifier('String'), [path.node.expressions[index]])]
        : [quasi.value.cooked]);
    }
    if (path.isBinaryExpression({ operator: '+' })) {
      const left = patternParts(path.get('left'));
      const right = patternParts(path.get('right'));
      // Only flatten a real string concatenation: one side must already be known to be a string.
      if (left && right) return [...left, ...right];
      if (left) return [...left, path.node.right];
      if (right) return [path.node.left, ...right];
    }
    return null;
  }

  function lowerCall(path) {
    const { node } = path;
    if (!t.isIdentifier(node.callee, { name: 'RegExp' }) || path.scope.getBinding('RegExp')) return;
    if (node.arguments.length !== 2) return;
    const flags = path.get('arguments.1').evaluate();
    if (!flags.confident || typeof flags.value !== 'string' || !LOWERED_FLAGS.test(flags.value)) return;
    const parts = patternParts(path.get('arguments.0'));
    if (!parts) throw path.buildCodeFrameError('A RegExp with the "' + flags.value + '" flag needs a string pattern the build can read');
    let lowered;
    try {
      lowered = lowerPattern(parts, flags.value);
    } catch (error) {
      throw path.buildCodeFrameError('Cannot lower this RegExp for Chromium 30: ' + error.message);
    }
    const nodes = lowered.parts.map(part => typeof part === 'string' ? t.stringLiteral(part) : part);
    // A leading string literal makes every `+` a string concatenation, as it was in the source.
    if (!t.isStringLiteral(nodes[0])) nodes.unshift(t.stringLiteral(''));
    const pattern = nodes.reduce((sum, part) => t.binaryExpression('+', sum, part));
    path.node.arguments = [pattern, t.stringLiteral(lowered.flags)];
  }

  return {
    name: 'phonebox-legacy-regexp',
    visitor: { NewExpression: lowerCall, CallExpression: lowerCall },
  };
}
