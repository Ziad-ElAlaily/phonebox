// Where the legacy build reads from and writes to, and what it targets. Every path is derived from this file's own
// location so the build behaves the same from any working directory, on Linux and on Windows.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** tools/legacy-build */
export const TOOL_DIR = path.resolve(here, '..');
/** The repository root. */
export const REPO_DIR = path.resolve(TOOL_DIR, '..', '..');
/** The modern panel: the only source of the panel's own code, read but never written. */
export const SOURCE_DIR = path.join(REPO_DIR, 'android', 'app', 'src', 'main', 'assets', 'www');
/** Generated output for the legacy flavor (gitignored). */
export const OUTPUT_DIR = path.join(REPO_DIR, 'android', 'app', 'src', 'legacy', 'assets', 'www');
/** Legacy-only sources: boot screen, shims, the layout renderer and the widget compat registry. */
export const LEGACY_SRC_DIR = path.join(TOOL_DIR, 'src');

/** Android 4.4.2's WebView, which can't be updated. */
export const BROWSER_TARGET = 'chrome 30';

/** Output file names, referenced by the rewritten index.html. */
export const OUT_SCRIPT = 'panel.legacy.js';
export const OUT_STYLE = 'panel.legacy.css';

/**
 * The modern panel's classic scripts, in index.html order, that the legacy bundle runs before main.js.
 * cq-units.js is left out on purpose: it fills in container query units through custom properties, which
 * Chromium 30 doesn't have either, so it could only cost time at boot.
 */
export const CLASSIC_SCRIPTS = [
  'compat.js',
  'locale-existing.js',
  'locale-tr.js',
  'locale-ja.js',
  'locale-ko.js',
  'locale-id.js',
  'locale-th.js',
  'locale-uk.js',
  'locale-hi.js',
  'locale-cs.js',
  'locale-ro.js',
  'locale-ar.js',
  'locale-zh-Hant.js',
  'locale-zz-night.js',
  'i18n.js',
];

/** The panel's ES module entry. */
export const MODULE_ENTRY = 'main.js';

/** The modern stylesheets, in index.html order; the legacy renderer's sheet is appended after them. */
export const STYLESHEETS = ['style.css', 'controls.css', 'appearance.css'];
