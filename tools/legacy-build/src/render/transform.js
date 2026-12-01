// Build-only edits keep the upstream panel's layout and lifecycle shared with modern.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { SOURCE_DIR, STYLESHEETS } from '../../lib/config.js';

const CSS_ID = 'phonebox:legacy-css';
const runtime = fileURLToPath(new URL('./index.js', import.meta.url)).replaceAll('\\', '/');
const compat = fileURLToPath(new URL('../widgets-compat/registry.js', import.meta.url)).replaceAll('\\', '/');

function replace(source, pattern, replacement) {
  const edited = source.replace(pattern, replacement);
  if (edited === source) throw new Error('Legacy render anchor changed: ' + pattern);
  return edited;
}

export function transformMain(source) {
  let code = source;
  const edit = (pattern, replacement) => { code = replace(code, pattern, replacement); };
  edit("export const pager = $('pager');", "export const pager = $('pager');\nconst legacyPager = legacy.initPager(pager, goPage);");
  edit('const def = W[w.type];\n      if (!def) continue;', 'const def = legacy.legacyDefinition(w.type, W[w.type]);');
  edit(/    if \(pl\) \{ grid\.style\.gridTemplateColumns[^\n]+\n    if \(own\) \{ grid\.style\.gridTemplateColumns[^\n]+/,
    '    legacy.configureGrid(grid, own ? UPRIGHT_COLS : pl ? viewport.cols : designed.cols, own ? UPRIGHT_ROWS : pl ? pl.rows : designed.rows, pageAppearance);');
  edit(/      box\.style\.gridArea = [^\n]+/, '      legacy.placeBox(grid, box, at, appearance);');
  edit(/      let inst;\n      try \{ inst = def\.create[^\n]+/, '      const inst = legacy.mountWidget(def, box, ctx);');
  edit(/    PhoneBoxAppearance\.page\(sec, grid, pageAppearance\);\n/, '');
  edit(/m\.ctx\.box\.style\.gridArea = [^\n]+;/, 'legacy.placeBox(m.ctx.box.parentElement, m.ctx.box, a);');
  edit(/(legacy\.placeBox\(m\.ctx\.box\.parentElement, m\.ctx\.box, a\); \})/, '$1\n  legacy.reflow(pager);');
  edit(/export let snapTimer = 0;\n[^\n]+\nconst pageWidth = [^\n]+\n/, '');
  edit(/  if \(!instant\) \{ pager\.scrollTo[\s\S]*?snapTimer = setTimeout[^\n]+/,
    '  legacyPager.go(i, instant, () => legacy.reflow(pager));\n  onScroll();');
  edit('const p = Math.round(pager.scrollLeft / pageWidth());', 'const p = legacyPager.page();');
  edit("pager.addEventListener('scroll', onScroll, { passive: true });", '');
  edit(/\/\/ Edge swipe wrap-around:[\s\S]*?(?=const WAKE_MS)/, '');
  edit('getComputedStyle(document.documentElement).getPropertyValue(name).trim()', 'legacy.themeValue(name)');
  edit("document.documentElement.style.setProperty('--accent', `rgb(${DEFAULT_AMBIENT})`);", 'legacy.accent(pager, `rgb(${DEFAULT_AMBIENT})`);');
  edit('try { m.inst.update?.(kind, background); }', 'try { if (legacy.redraw(m.inst, kind)) m.inst.update?.(kind, background); }');
  edit(/setTimeout\(poll, (\d+)\)/g, 'setTimeout(poll, legacy.performance.pollDelay($1))');
  edit(/setInterval\((?=[^\n]*(?:loadApprovals|loadWeather|loadQuotas|loadLlamaSwap|loadCalendar|loadWork|loadProcs|loadConfig|watchMedia|reportBattery)\b[^\n]*\);)/g, 'legacy.pollEvery(');
  edit("emit('fast'); beat();", "emit('fast'); if (legacy.performance.current().animation !== 'off') beat();");
  return 'import * as legacy from ' + JSON.stringify(runtime) + ';\n' + code;
}

function transformAppearance(source) {
  let code = replace(source, /  const scaledSheets[\s\S]*?(?=  function resolve)/, '');
  code = replace(code, /  function widget\([\s\S]*?(?=  function page)/,
    '  const widget = (element, appearance = {}) => widgetAppearance(element, appearance, fonts);\n');
  return 'import { widgetAppearance } from ' + JSON.stringify(runtime) + ';\n' + code;
}

function transformStack(source) {
  let code = replace(source, 'const def = W[item.type];', 'const def = legacyDefinition(item.type, W[item.type]);');
  code = replace(code, /      let inst = \{\};[\s\S]*?(?=      \/\/ Children can narrow)/,
    '      const inst = mountWidget(def, subBox, subCtx);\n\n');
  return 'import { legacyDefinition, mountWidget } from ' + JSON.stringify(compat) + ';\n' + code;
}

const SIMPLE_THEME = /^body\[data-theme="([\w-]+)"\]$/;
const DROP_PROPERTY = /^(?:--|(?:-webkit-)?(?:backdrop-)?filter$|container(?:-|$)|scroll-snap|grid(?:-|$)|will-change$)/;
const CQ = /\dcq(?:w|h|i|b|min|max)\b/;

function cssData(plugin) {
  const rules = [];
  const themes = { default: {} };
  for (const name of STYLESHEETS) {
    const file = path.join(SOURCE_DIR, name);
    plugin.addWatchFile(file);
    const root = postcss.parse(readFileSync(file, 'utf8'), { from: file });
    root.walkRules((rule) => {
      const media = [];
      for (let parent = rule.parent; parent.type !== 'root'; parent = parent.parent) {
        if (parent.name === 'media') media.unshift(parent.params);
        else if (parent.name !== 'supports' || !CQ.test(parent.params) || /^not\b/.test(parent.params)) return;
      }
      const theme = rule.selector === ':root' ? 'default' : SIMPLE_THEME.exec(rule.selector)?.[1];
      const vars = [];
      const decls = [];
      rule.walkDecls((decl) => {
        if (decl.prop.startsWith('--')) vars.push([decl.prop, decl.value]);
        if (DROP_PROPERTY.test(decl.prop) || /color-mix\(|env\(/.test(decl.value)) return;
        if (decl.prop === 'font-size' || CQ.test(decl.value) || decl.value.includes('var(')) {
          decls.push([decl.prop, decl.value, decl.important || false]);
        }
      });
      if (rule.selector === 'body.pagebar-docked') {
        for (const [key, value] of vars) themes.default[key] = value;
      }
      if (theme) themes[theme] = Object.assign(themes[theme] || {}, Object.fromEntries(vars));
      // A single unsupported selector invalidates the entire rule in Chromium 30.
      const selectors = rule.selectors.filter((selector) => !/:(?:is|where|has|focus-visible)\b|:not\([^)]*,/.test(selector));
      if (decls.length && selectors.length) rules.push({ selectors, media, decls, variables: Object.fromEntries(vars) });
    });
  }
  themes.default['--pad-l'] = themes.default['--pad-r'] = '14px';
  // Rollup's virtual CSS module bypasses Babel's file filter.
  return 'export var rules = ' + JSON.stringify(rules) + ';\nexport var themes = ' + JSON.stringify(themes) + ';';
}

export function renderTransform() {
  return {
    name: 'phonebox-legacy-render',
    resolveId(id) {
      if (id === CSS_ID) return '\0' + CSS_ID;
      return null;
    },
    load(id) {
      if (id === '\0' + CSS_ID) return cssData(this);
      return null;
    },
    transform(code, id) {
      const transforms = { 'main.js': transformMain, 'appearance.js': transformAppearance, 'widgets/stack.js': transformStack };
      const relative = path.relative(SOURCE_DIR, id).replaceAll('\\', '/');
      const transform = transforms[relative];
      return transform ? { code: transform(code), map: null } : null;
    },
  };
}
