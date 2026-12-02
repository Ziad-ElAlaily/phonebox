import { mkdir, readFile, readdir, rm, writeFile, cp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { rollup } from 'rollup';
import { babel } from '@rollup/plugin-babel';
import commonjs from '@rollup/plugin-commonjs';
import terser from '@rollup/plugin-terser';
import presetEnv from '@babel/preset-env';
import postcss from 'postcss';
import { bridgeTransform } from './lib/bridge-transform.js';
import { localePacks, readLanguageCodes } from './lib/locale-packs.js';
import { regExpCheck } from './lib/regexp-check.js';
import { legacyRegExpPlugin } from './lib/regexp-transform.js';
import { renderTransform } from './src/render/transform.js';
import autoprefixer from 'autoprefixer';
import customProperties from 'postcss-custom-properties';
import {
  BROWSER_TARGET, CLASSIC_SCRIPTS, FALLBACK_LANGUAGE, LANGUAGE_LIST_SCRIPT, LEGACY_SRC_DIR, LOCALE_PACK_FILE,
  LOCALE_PACK_GLOBAL, LOCALE_SCRIPTS, MODULE_ENTRY, OUTPUT_DIR, OUT_SCRIPT, OUT_STYLE, SOURCE_DIR, STYLESHEETS, TOOL_DIR, localePackFile,
} from './lib/config.js';

const require = createRequire(import.meta.url);
const entryId = '\0phonebox-legacy-entry';
const shims = [
  'dom', 'event-listener-options', 'intl', 'abort-controller',
  'resize-observer', 'pointer-events', 'fetch', 'agent-images', 'media',
];

const entries = [
  ...shims.map(name => path.join(LEGACY_SRC_DIR, 'shims', name + '.js')),
  ...CLASSIC_SCRIPTS.map(name => path.join(SOURCE_DIR, name)),
  path.join(LEGACY_SRC_DIR, 'render', 'index.js'),
  path.join(SOURCE_DIR, MODULE_ENTRY),
];

const languageCodes = await readLanguageCodes(path.join(SOURCE_DIR, LANGUAGE_LIST_SCRIPT));

const bundle = await rollup({
  input: entryId,
  plugins: [
    {
      name: 'phonebox-legacy-entry',
      resolveId(id) {
        if (id === entryId) return id;
        if (id.startsWith('core-js/')) return require.resolve(id);
        return null;
      },
      load(id) {
        if (id === entryId) return entries.map(file => 'import ' + JSON.stringify(file.replaceAll('\\', '/')) + ';').join('\n');
        return null;
      },
    },
    localePacks({
      files: LOCALE_SCRIPTS.map(name => path.join(SOURCE_DIR, name)),
      codes: languageCodes,
      fallback: FALLBACK_LANGUAGE,
      globalName: LOCALE_PACK_GLOBAL,
      fileName: localePackFile,
    }),
    renderTransform(),
    bridgeTransform(),
    babel({
      babelHelpers: 'bundled',
      babelrc: false,
      configFile: false,
      exclude: /node_modules/,
      plugins: [legacyRegExpPlugin],
      presets: [[presetEnv, {
        targets: BROWSER_TARGET,
        modules: false,
        useBuiltIns: 'usage',
        corejs: require('core-js/package.json').version,
      }]],
    }),
    regExpCheck(),
    commonjs(),
  ],
  onwarn(warning, warn) {
    if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message);
    warn(warning);
  },
});

const { output: [script, ...localePackAssets] } = await bundle.generate({
  format: 'iife',
  generatedCode: 'es5',
  inlineDynamicImports: true,
  // Chromium 30 on the tablet parses the whole bundle before the panel can start, so every byte counts.
  plugins: [terser({ ecma: 5, format: { comments: false } })],
});
await bundle.close();

const styles = STYLESHEETS.map(name => path.join(SOURCE_DIR, name));
styles.push(path.join(LEGACY_SRC_DIR, 'render', 'index.css'));
const css = (await Promise.all(styles.map(file => readFile(file, 'utf8')))).join('\n');
const staticCss = await postcss([
  customProperties({ preserve: false }),
  {
    postcssPlugin: 'phonebox-static-fallbacks',
    OnceExit(root) {
      root.walkDecls(declaration => {
        if (declaration.prop.startsWith('--') || /\bvar\(/.test(declaration.value)) declaration.remove();
      });
    },
  },
  autoprefixer({ overrideBrowserslist: [BROWSER_TARGET] }),
]).process(css, { from: undefined });

const localeLoader = await readFile(path.join(LEGACY_SRC_DIR, 'locale-loader.js'), 'utf8')
  + 'loadLocalePack(' + JSON.stringify(languageCodes) + ', ' + JSON.stringify(FALLBACK_LANGUAGE)
  + ', ' + JSON.stringify(LOCALE_PACK_FILE) + ');\n';
let html = await readFile(path.join(SOURCE_DIR, 'index.html'), 'utf8');
// The first inline script warns about modern syntax. Keep the independent boot error handler.
html = html.replace(/<script>[\s\S]*?<\/script>/, '')
  .replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>/g, '')
  .replace(', viewport-fit=cover', '')
  .replace('<head>', '<head>\n<meta http-equiv="Content-Security-Policy" content="frame-src \'none\'; object-src \'none\'">')
  .replace(/<title>[^<]*<\/title>/, '<title>PhoneBox Legacy</title>')
  .replace(/<link rel="stylesheet"[^>]*>/g, '')
  .replace('</head>', '<link rel="stylesheet" href="' + OUT_STYLE + '">\n</head>')
  .replace('</body>', '<script>\n' + localeLoader + '</script>\n<script src="' + OUT_SCRIPT + '"></script>\n</body>');

await rm(OUTPUT_DIR, { recursive: true, force: true });
await mkdir(OUTPUT_DIR, { recursive: true });
for (const asset of await readdir(SOURCE_DIR, { withFileTypes: true })) {
  if (asset.name === 'index.html' || /\.(js|css)$/.test(asset.name) || asset.name === 'widgets') continue;
  await cp(path.join(SOURCE_DIR, asset.name), path.join(OUTPUT_DIR, asset.name), { recursive: true });
}
await Promise.all([
  writeFile(path.join(OUTPUT_DIR, OUT_SCRIPT), script.code),
  writeFile(path.join(OUTPUT_DIR, OUT_STYLE), staticCss.css),
  writeFile(path.join(OUTPUT_DIR, 'index.html'), html),
  ...localePackAssets.map(asset => writeFile(path.join(OUTPUT_DIR, asset.fileName), asset.source)),
]);
console.log('Built ' + path.relative(TOOL_DIR, OUTPUT_DIR));
