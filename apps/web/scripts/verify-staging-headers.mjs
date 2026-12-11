import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const mode = process.env.APP_CSP_REPORT_ONLY === '1';
const origin = process.argv[2];
assert.match(
  origin ?? '',
  /^https:\/\/(?:[0-9a-f]{8}\.)?expresiones-astro-staging\.pages\.dev$/u,
);
const strictCsp = 'content-security-policy';
const tested = [
  '/',
  '/ayuda/',
  '/catalogo/',
  '/coordinar/',
  '/revisar/',
  '/producto/fase6-muestra-catalogo/',
  '/api/catalog',
  '/sitemap.xml',
];
function includesDirective(csp, name, value) {
  const actual = csp
    ?.split(';')
    .map((piece) => piece.trim())
    .find((piece) => piece.startsWith(name + ' '));
  assert.equal(actual, name + ' ' + value);
}
for (const path of tested) {
  const response = await fetch(origin + path, {
    signal: AbortSignal.timeout(7000),
    redirect: 'error',
  });
  assert.equal(response.status, 200, path);
  const headers = response.headers;
  assert.match(
    headers.get('strict-transport-security') ?? '',
    /^max-age=31536000/u,
    path,
  );
  assert.equal(headers.get('x-frame-options'), 'DENY', path);
  assert.equal(headers.get('access-control-allow-origin'), null, path);
  assert.equal(headers.get('x-content-type-options'), 'nosniff', path);
  assert.equal(
    headers.get('referrer-policy'),
    'strict-origin-when-cross-origin',
    path,
  );
  assert.match(
    headers.get('permissions-policy') ?? '',
    /camera=\(\), microphone=\(\)/u,
    path,
  );
  const html = headers.get('content-type')?.includes('text/html');
  const csp = headers.get(
    html && mode ? strictCsp + '-report-only' : strictCsp,
  );
  includesDirective(csp, 'frame-ancestors', "'none'");
  includesDirective(csp, 'base-uri', "'self'");
  includesDirective(csp, 'object-src', "'none'");
  if (html) {
    assert.doesNotMatch(
      csp ?? '',
      /'unsafe-eval'|'unsafe-inline'|\.supabase\.co/u,
    );
    assert.match(csp ?? '', /script-src 'self'/u);
    includesDirective(
      csp,
      'frame-src',
      path === '/revisar/'
        ? 'https://challenges.cloudflare.com https://www.openstreetmap.org'
        : path === '/coordinar/'
          ? 'https://www.openstreetmap.org'
          : "'none'",
    );
  }
  await response.body?.cancel();
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    locale: 'es-PE',
    timezoneId: 'America/Lima',
  });
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  await context.addInitScript(() => {
    globalThis.policyEvents = [];
    globalThis.addEventListener('securitypolicyviolation', (event) => {
      globalThis.policyEvents.push([
        event.effectiveDirective,
        event.disposition,
      ]);
    });
  });
  for (const path of [
    '/',
    '/catalogo/',
    '/producto/fase6-muestra-catalogo/',
    '/carrito/',
    '/coordinar/',
    '/revisar/',
  ]) {
    const page = await context.newPage();
    const response = await page.goto(origin + path, {
      waitUntil: 'load',
      timeout: 20_000,
    });
    assert.equal(response?.status(), 200, path);
    if (path === '/producto/fase6-muestra-catalogo/')
      await page
        .getByLabel('Variante', { exact: true })
        .waitFor({ timeout: 7000 });
    if (path === '/') {
      await page
        .getByRole('button', { name: 'Cerrar guía de Jashy', exact: true })
        .click();
      await page.getByRole('button', { name: 'Buscar', exact: true }).click();
      await page.locator('[data-home-grid]').waitFor();
    }
    assert.deepEqual(
      await page.evaluate(() => globalThis.policyEvents),
      [],
      path,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(
  `8 respuestas y 6 recorridos de navegador sin incidencias de CSP (${mode ? 'Report-Only' : 'bloqueante'}).`,
);
