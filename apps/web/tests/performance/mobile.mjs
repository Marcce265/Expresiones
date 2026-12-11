import assert from 'node:assert/strict';
import { brotliCompressSync } from 'node:zlib';
import { chromium, devices } from '@playwright/test';

const staging = 'https://expresiones-astro-staging.pages.dev';
const target = process.argv[2] ?? staging;
assert.match(
  target,
  /^https:\/\/(?:[a-f0-9]{8}\.)?expresiones-astro-staging\.pages\.dev$/u,
);
const get = async (pathname) => {
  assert.ok(pathname.startsWith('/') && !pathname.startsWith('//'));
  const response = await fetch(target + pathname, {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  assert.equal(response.status, 200, pathname);
  return response;
};
const catalog = Buffer.from(await (await get('/api/catalog')).arrayBuffer());
const brotliBytes = brotliCompressSync(catalog).byteLength;
assert.ok(brotliBytes <= 75_000);
const product = JSON.parse(catalog.toString()).products.find(
  ({ id }) => id === 'fase6-muestra-catalogo',
);
assert.ok(product, 'Falta el producto de referencia.');
const draft = {
  version: 2,
  products: [product],
  lines: [
    {
      productId: product.id,
      variantId: 'marfil',
      quantity: 1,
      customization: '',
    },
  ],
};
const routes = [
  { path: '/', interaction: 'search', js: 120_000 },
  { path: '/catalogo/', interaction: 'search', js: 200_000 },
  {
    path: '/producto/' + product.id + '/',
    interaction: 'variant',
    js: 200_000,
  },
  { path: '/terminos/', interaction: 'navigation', js: 120_000 },
  { path: '/cotizacion/', interaction: 'navigation', js: 200_000 },
  { path: '/coordinar/', interaction: 'delivery', js: 250_000 },
];
const browser = await chromium.launch();
const samples = 5;
const percentile = (values, fraction) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1];
const results = [];
try {
  for (const { path, interaction, js } of routes) {
    const series = [];
    for (let run = 1; run <= samples; run++) {
      const context = await browser.newContext({
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        locale: 'es-PE',
        timezoneId: 'America/Lima',
        serviceWorkers: 'block',
      });
      try {
        const page = await context.newPage();
        const requested = [];
        const sockets = [];
        page.on('request', (request) => requested.push(request.url()));
        page.on('websocket', (socket) => sockets.push(socket.url()));
        await context.route('**/*', (route) =>
          new URL(route.request().url()).origin === target
            ? route.continue()
            : route.abort(),
        );
        if (path === '/coordinar/') {
          await context.route(
            'https://www.openstreetmap.org/export/embed.html?**',
            (route) =>
              route.fulfill({
                contentType: 'text/html',
                body: '<title>Mapa de prueba</title>',
              }),
          );
        }
        if (path === '/coordinar/' || path === '/cotizacion/') {
          await page.addInitScript((fixture) => {
            localStorage.setItem(
              'expresiones.cart.v2',
              JSON.stringify(fixture),
            );
          }, draft);
        }
        await page.addInitScript(() => {
          const measures = { lcp: 0, cls: 0, inp: 0, interactions: 0 };
          globalThis.gate18Measures = measures;
          new PerformanceObserver((list) => {
            for (const record of list.getEntries())
              measures.lcp = record.startTime;
          }).observe({ type: 'largest-contentful-paint', buffered: true });
          let sessionStart = 0,
            last = 0,
            score = 0;
          new PerformanceObserver((list) => {
            for (const record of list.getEntries()) {
              if (record.hadRecentInput) continue;
              if (
                record.startTime - last > 1000 ||
                record.startTime - sessionStart > 5000
              ) {
                sessionStart = record.startTime;
                score = 0;
              }
              last = record.startTime;
              score += record.value;
              measures.cls = Math.max(measures.cls, score);
            }
          }).observe({ type: 'layout-shift', buffered: true });
          new PerformanceObserver((list) => {
            for (const event of list.getEntries()) {
              if (event.interactionId)
                measures.inp = Math.max(measures.inp, event.duration);
            }
            measures.interactions = globalThis.performance.interactionCount;
          }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
        });
        const devtools = await context.newCDPSession(page);
        await devtools.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await devtools.send('Network.enable');
        await devtools.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 80,
          downloadThroughput: 400_000,
          uploadThroughput: 160_000,
          connectionType: 'cellular4g',
        });
        const response = await page.goto(target + path, {
          waitUntil: 'load',
          timeout: 25000,
        });
        assert.equal(response?.status(), 200, path);
        await page.evaluate(() =>
          globalThis.document.fonts.ready.then(() => true),
        );
        // Wait for the automatic initial snapshot refresh as part of the first view.
        await page.waitForTimeout(2500);
        const greeting = page.getByRole('dialog', { name: '¡Hola! Soy Jashy' });
        if (await greeting.isVisible())
          await greeting
            .getByRole('button', { name: 'Cerrar guía de Jashy' })
            .click();
        const firstView = await page.evaluate(() => {
          const nav = globalThis.performance.getEntriesByType('navigation')[0];
          const entries = globalThis.performance.getEntriesByType('resource');
          return {
            bytes:
              nav.transferSize +
              entries.reduce((total, entry) => total + entry.transferSize, 0),
            js: entries
              .filter((entry) => /\.m?js(?:\?|$)/u.test(entry.name))
              .reduce((total, entry) => total + entry.encodedBodySize, 0),
            fonts: entries
              .filter((entry) => entry.name.endsWith('.woff2'))
              .reduce((total, entry) => total + entry.encodedBodySize, 0),
            lcp: globalThis.gate18Measures.lcp,
            cls: globalThis.gate18Measures.cls,
          };
        });
        assert.ok(firstView.lcp > 0, path + ' sin LCP');
        assert.ok(
          firstView.bytes > 0 && firstView.bytes <= 700_000,
          JSON.stringify({ path, ...firstView }),
        );
        assert.ok(
          firstView.js <= js && firstView.fonts <= 120_000,
          JSON.stringify({ path, ...firstView }),
        );
        if (interaction === 'variant') {
          const select = page.getByLabel('Variante', { exact: true });
          await select.focus();
          await select.press('ArrowDown');
        } else if (interaction === 'search') {
          const input = page.getByRole('searchbox');
          await input.pressSequentially('cinta');
          await input.press('Enter');
        } else if (interaction === 'delivery') {
          await page.locator('input[value="shalom"]').check({ timeout: 8000 });
        } else if (await page.locator('a[href="/ayuda/"]').first().count()) {
          const help = page
            .locator('a[href="/ayuda/"]')
            .filter({ visible: true })
            .first();
          await help.focus();
          // Use keyboard navigation in the shell without fetching another document.
          await page.keyboard.press('Tab');
        }
        await page.waitForTimeout(250);
        const measured = await page.evaluate(() => ({
          duration: globalThis.gate18Measures.inp,
          count: globalThis.performance.interactionCount,
        }));
        if (interaction !== 'navigation')
          assert.ok(measured.count > 0, path + ' sin interacción');
        const inp =
          interaction === 'navigation' ? null : Math.max(16, measured.duration);
        assert.deepEqual(sockets, []);
        assert.deepEqual(
          requested.filter(
            (url) =>
              /\/admin\/|\/api\/admin\/|\/api\/quote-file|[.]wasm|[.]xlsx|[.]pdf/iu.test(
                url,
              ) ||
              (path !== '/coordinar/' && /\/map[.]|openstreetmap/iu.test(url)),
          ),
          [],
        );
        series.push({ ...firstView, inp });
      } finally {
        await context.close();
      }
    }
    const measurements = {
      route: path,
      visits: series.length,
      lcpP75: Math.round(
        percentile(
          series.map((item) => item.lcp),
          0.75,
        ),
      ),
      inpP75:
        interaction === 'navigation'
          ? null
          : percentile(
              series.map((item) => item.inp),
              0.75,
            ),
      clsMax: Math.max(...series.map((item) => item.cls)),
      firstViewMax: Math.max(...series.map((item) => item.bytes)),
      jsMax: Math.max(...series.map((item) => item.js)),
      fontMax: Math.max(...series.map((item) => item.fonts)),
    };
    console.log(JSON.stringify(measurements));
    assert.ok(
      measurements.lcpP75 <= 2500 &&
        (measurements.inpP75 ?? 0) <= 200 &&
        measurements.clsMax <= 0.1,
      path,
    );
    results.push(measurements);
  }
} finally {
  await browser.close();
}
assert.equal(results.length, routes.length);

if (target === staging) {
  const weight = {};
  for (const [label, path, limit] of [
    ['thumbnail', product.thumbnailUrl, 90_000],
    ['detail', product.imageUrl, 350_000],
  ]) {
    assert.match(path, /^\/media\/catalog\//u);
    const response = await get(path);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.match(response.headers.get('cache-control') ?? '', /\bimmutable\b/u);
    weight[label] = (await response.arrayBuffer()).byteLength;
    assert.ok(weight[label] <= limit, label + ' supera su presupuesto.');
  }
  console.log(JSON.stringify({ brotliBytes, ...weight }));
}
