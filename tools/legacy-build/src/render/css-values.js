// CSS variable fallbacks may themselves contain functions or other variables.
const VARIABLE = /var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\((?:[^()]|\([^()]*\))*\))*))?\)/g;
const CQ = /(-?\d*\.?\d+)cq(w|h|i|b|min|max)\b/g;

export function resolveVariables(value, variables, chain = []) {
  return value.replace(VARIABLE, (_, name, fallback = '') => {
    if (chain.includes(name) || variables[name] == null) return resolveVariables(fallback, variables, chain);
    return resolveVariables(variables[name], variables, chain.concat(name));
  });
}

export function resolveSize(value, { width, height }, viewport) {
  const sizes = { w: width, i: width, h: height, b: height, min: Math.min(width, height), max: Math.max(width, height) };
  const viewportSizes = { vw: viewport.width, vh: viewport.height, vmin: Math.min(viewport.width, viewport.height), vmax: Math.max(viewport.width, viewport.height) };
  let result = value.replace(CQ, (_, number, unit) => pixels(number * sizes[unit] / 100));
  // Chromium 30 can use calc() for lengths but has no min(), max() or clamp().
  result = result.replace(/(-?\d*\.?\d+)(vmin|vmax|vw|vh)\b/g, (_, number, unit) => pixels(number * viewportSizes[unit] / 100));
  return result.replace(/\b(clamp|min|max)\(([-\d.,\spx]+)\)/g, (expression, operation, args) => {
    const lengths = args.split(',').map((arg) => arg.trim());
    if (!lengths.every((arg) => /^-?\d*\.?\d+px$/.test(arg) || arg === '0')) return expression;
    const numbers = lengths.map(parseFloat);
    if (operation === 'clamp') return pixels(Math.max(numbers[0], Math.min(numbers[1], numbers[2])));
    return pixels(Math[operation](...numbers));
  });
}

export function pixels(value) {
  return Math.round(value * 100) / 100 + 'px';
}
