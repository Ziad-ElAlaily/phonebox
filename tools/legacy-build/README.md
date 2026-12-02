# PhoneBox legacy panel build

Run from this directory with Node 18 or later and npm. The build reads the modern panel and writes the generated Android legacy asset directory.

    npm ci
    npm run build

Install Playwright Chromium once, then run the build checks and browser smoke test.

    npx playwright install chromium
    npm test

The syntax tests parse the bundle and inline boot code as classic ES5 scripts. The smoke test uses current Chromium and a stubbed AndroidAgent. Test behavior on the Android API 19 WebView separately.

The build requires the renderer and widget restrictions under `src/render` and `src/widgets-compat`. The render transform runs before Babel and reads the original CSS through a virtual module.

Chromium 30 can't build regular expressions with the `u`, `s` or `y` flag. `lib/regexp-transform.js` lowers `RegExp(…)` calls that use `u` or `s` to ES5 patterns with regexpu-core, and `lib/regexp-check.js` fails the build if a panel module still has such a flag or non-ES5 regex syntax.

Translations ship as one pack per language (`locale.<code>.js`), so the WebView parses only the language in use. `lib/locale-packs.js` rewrites every object literal keyed by language codes in the locale scripts, keeps English in the bundle, and fails the build if any such literal reaches it. `src/locale-loader.js` is inlined into index.html and writes the pack's script tag before the bundle loads. It picks the language the way i18n.js does and reloads the panel when the language preference changes. A missing pack leaves the text in English.
