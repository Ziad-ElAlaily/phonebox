// Finds regular expressions that Chromium 30 can't build: a literal or `RegExp` constructor call with a flag ES5 lacks
// (`u`, `s`, `y`), or a static pattern that isn't ES5 syntax (lookbehind, named groups, `\p{…}`, `\u{…}`).
import { parse } from 'acorn';

const UNSUPPORTED_FLAGS = /[suy]/;

/** Returns why `pattern` with `flags` fails in an ES5 engine, or null when it is fine. */
function es5RegExpError(pattern, flags) {
  if (UNSUPPORTED_FLAGS.test(flags)) return 'flags "' + flags + '"';
  // Only the pattern is judged here: other newer flags (`d`) appear in core-js feature probes, which guard them.
  const es5Flags = flags.replace(/[^gim]/g, '');
  let source;
  try {
    // Node's RegExp source escapes slashes and line breaks, so it can be written back as a literal.
    source = new RegExp(pattern, es5Flags).source;
  } catch (error) {
    return error.message;
  }
  try {
    parse('/' + source + '/' + es5Flags, { ecmaVersion: 5 });
  } catch (error) {
    return 'pattern /' + source + '/ is not ES5: ' + error.message;
  }
  return null;
}

/** The value of a string literal node, or undefined for anything else. */
function stringValue(node) {
  return node?.type === 'Literal' && typeof node.value === 'string' ? node.value : undefined;
}

/** Whether a call's callee is the global `RegExp`, called directly or as `window.RegExp`. */
function isRegExpCallee(callee) {
  return callee.type === 'Identifier' ? callee.name === 'RegExp'
    : callee.type === 'MemberExpression' && (callee.property.name ?? callee.property.value) === 'RegExp';
}

/**
 * Lists the unsupported regular expressions in a script or module's source.
 * Calls whose flags or pattern are computed at run time can't be judged here and are left out.
 *
 * @param {string} code JavaScript source
 * @param {'script' | 'module'} sourceType how to parse it
 * @returns {string[]} one line per problem, with its position
 */
export function findUnsupportedRegExps(code, sourceType = 'script') {
  const problems = [];
  const report = (node, reason) => problems.push(reason + ' at offset ' + node.start);
  const pending = [parse(code, { ecmaVersion: 'latest', sourceType })];
  while (pending.length) {
    const node = pending.pop();
    if (node.type === 'Literal' && node.regex) {
      const reason = es5RegExpError(node.regex.pattern, node.regex.flags);
      if (reason) report(node, 'Regex literal: ' + reason);
    } else if ((node.type === 'NewExpression' || node.type === 'CallExpression') && isRegExpCallee(node.callee)) {
      const [patternNode, flagsNode] = node.arguments;
      const flags = flagsNode ? stringValue(flagsNode) : '';
      const pattern = stringValue(patternNode);
      if (flags !== undefined && UNSUPPORTED_FLAGS.test(flags)) report(node, 'RegExp call: flags "' + flags + '"');
      else if (flags !== undefined && pattern !== undefined) {
        const reason = es5RegExpError(pattern, flags);
        if (reason) report(node, 'RegExp call: ' + reason);
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) pending.push(...value.filter(item => item?.type));
      else if (value?.type) pending.push(value);
    }
  }
  return problems;
}

/** Rollup plugin that fails the build when a panel module (not a dependency) still holds such a regular expression. */
export function regExpCheck() {
  return {
    name: 'phonebox-legacy-regexp-check',
    transform(code, id) {
      if (id.includes('node_modules') || id.startsWith('\0')) return null;
      const problems = findUnsupportedRegExps(code, 'module');
      if (problems.length) this.error('Chromium 30 cannot build these regular expressions:\n' + problems.join('\n'));
      return null;
    },
  };
}
