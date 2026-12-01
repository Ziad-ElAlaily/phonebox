import { rules, themes } from 'phonebox:legacy-css';
import { pixels, resolveSize, resolveVariables } from './css-values.js';

const SIZED = /\dcq(?:w|h|i|b|min|max)\b/;
const UNSUPPORTED = /(?:\b(?:var|env|color-mix|clamp|min|max)\(|\dcq(?:w|h|i|b|min|max)\b)/;

export function panelStyles(doc) {
  const themeStyle = doc.createElement('style');
  const widgetStyle = doc.createElement('style');
  doc.head.appendChild(themeStyle);
  doc.head.appendChild(widgetStyle);
  let variables;
  let themeKey;
  let widgetCss = new Map();

  function declarations(decls, size, viewport, scale = 1, local = {}) {
    const values = Object.assign({}, variables, local);
    return decls.map(([prop, value, important]) => {
      let resolved = resolveVariables(value, values);
      resolved = resolveSize(resolved, size, viewport);
      if (prop === 'font-size' && /^-?\d*\.?\d+px$/.test(resolved)) {
        resolved = pixels(parseFloat(resolved) * scale);
      }
      return resolved && !UNSUPPORTED.test(resolved) ? prop + ':' + resolved + (important ? '!important' : '') + ';' : '';
    }).join('');
  }

  function theme() {
    const root = doc.documentElement;
    const viewport = { width: root.clientWidth, height: root.clientHeight };
    const key = [doc.body.dataset.theme, root.dataset.legacyAccent, viewport.width, viewport.height].join('/');
    if (key === themeKey) return false;
    themeKey = key;
    variables = Object.assign({}, themes.default, themes[doc.body.dataset.theme], {
      '--accent': root.dataset.legacyAccent || 'rgb(45, 212, 191)',
    });
    themeStyle.textContent = rules.map(({ selectors, media, decls, variables: local }) => {
      const text = declarations(decls.filter(([, value]) => value.includes('var(') && !SIZED.test(value)), viewport, viewport, 1, local);
      return wrap(media, selectors, text);
    }).join('');
    return true;
  }

  function widget(box, size, appearance) {
    theme();
    const scale = (appearance.fontScale || 100) / 100;
    const key = [size.width.toFixed(1), size.height.toFixed(1), scale].join('/');
    if (!widgetCss.has(key)) {
      const index = String(widgetCss.size);
      const scope = '[data-legacy-size="' + index + '"]';
      const viewport = { width: doc.documentElement.clientWidth, height: doc.documentElement.clientHeight };
      const css = rules.map(({ selectors, media, decls, variables: local }) => {
        const selected = decls.filter(([prop, value]) => SIZED.test(value) || (scale !== 1 && prop === 'font-size'));
        if (!selected.length) return '';
        const text = declarations(selected, size, viewport, scale, local);
        const scoped = selectors.flatMap((selector) => selector[0] === '.'
          ? [scope + selector, scope + ' ' + selector] : [scope + ' ' + selector]);
        return wrap(media, scoped, text);
      }).join('');
      widgetCss.set(key, { index, css });
    }
    box.dataset.legacySize = widgetCss.get(key).index;
  }

  return {
    theme,
    value: (name) => { theme(); return variables[name] || ''; },
    widget,
    beginWidgets() { widgetCss = new Map(); },
    commitWidgets() { widgetStyle.textContent = Array.from(widgetCss.values(), ({ css }) => css).join(''); },
  };
}

function wrap(media, selectors, text) {
  if (!text || !selectors.length) return '';
  const rule = selectors.join(',') + '{' + text + '}';
  return media.reduceRight((inner, query) => '@media ' + query + '{' + inner + '}', rule);
}
