import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { OUTPUT_DIR, OUT_SCRIPT, OUT_STYLE } from '../lib/config.js';

const assets = new Map([
  ['/index.html', ['index.html', 'text/html']],
  ['/' + OUT_SCRIPT, [OUT_SCRIPT, 'application/javascript']],
  ['/' + OUT_STYLE, [OUT_STYLE, 'text/css']],
]);

test('modern Chromium smoke loads the ES5 panel and routes requests through AndroidAgent', async t => {
  const server = createServer(async (request, response) => {
    const asset = assets.get(new URL(request.url, 'http://localhost').pathname);
    if (!asset) {
      response.writeHead(404).end();
      return;
    }
    try {
      const data = await readFile(path.join(OUTPUT_DIR, asset[0]));
      response.writeHead(200, { 'content-type': asset[1] }).end(data);
    } catch {
      response.writeHead(500).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  t.after(() => page.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    for (const name of ['Promise', 'Map', 'Set', 'WeakMap', 'AbortController', 'ResizeObserver']) {
      window[name] = undefined;
    }
    window.bridgeCalls = [];
    window.AndroidAgent = {
      agentRequest(key, id, method, pathname, body, timeout) {
        window.bridgeCalls.push({ key, method, pathname, body, timeout });
        const isProbe = pathname === '/api/config?smoke=1';
        const isImage = pathname === '/api/art?id=smoke';
        const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==';
        setTimeout(() => window.__pbAgentReply(id, isProbe || isImage ? 200 : 503,
          isImage ? 'image/png' : 'application/json', isImage ? png : isProbe ? '{"bridge":true}' : '{}', isImage), 0);
      },
    };
    window.addEventListener('load', () => {
      window.__phoneboxKey = 'smoke-key';
      if (window.__pbBridgeReady) window.__pbBridgeReady();
    });
  });
  await page.goto(origin + '/index.html');
  await page.waitForFunction(() => window.__pbUp === true);
  assert.deepEqual(await page.evaluate(async () => {
    const response = await fetch('/agent/api/config?smoke=1', { headers: { 'x-phonebox-timeout': '5000' } });
    return { reply: await response.json(), call: window.bridgeCalls.find(call => call.pathname === '/api/config?smoke=1') };
  }), {
    reply: { bridge: true },
    call: { key: 'smoke-key', method: 'GET', pathname: '/api/config?smoke=1', body: null, timeout: 5000 },
  });
  await page.waitForFunction(() => window.bridgeCalls.some(call => call.pathname.startsWith('/api/state')));
  assert.equal(await page.evaluate(() => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth);
    image.onerror = () => reject(new Error('Agent image failed to load'));
    image.src = '/agent/api/art?id=smoke';
  })), 1);
  assert.deepEqual(errors, []);

  await page.route('**/' + OUT_SCRIPT, route => route.abort());
  await page.reload();
  await page.locator('#jsfail').waitFor({ state: 'visible' });
  assert.match(await page.locator('#jsfail').innerText(), /LOAD FAIL/);
});
