# PhoneBox legacy panel build

Run from this directory with Node 18 or later and npm. The build reads the modern panel and writes the generated Android legacy asset directory.

    npm ci
    npm run build

Install Playwright Chromium once, then run the build checks and browser smoke test.

    npx playwright install chromium
    npm test

The syntax tests parse the bundle and inline boot code as classic ES5 scripts. The smoke test uses current Chromium and a stubbed AndroidAgent. Test behavior on the Android API 19 WebView separately.

The build requires the renderer and widget restrictions under `src/render` and `src/widgets-compat`. The render transform runs before Babel and reads the original CSS through a virtual module.
