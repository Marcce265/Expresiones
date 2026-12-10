import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  mkdtempSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const project = 'expresiones-astro-staging';
const stagingBranch = 'migracion/astro-web';
const {
  GITHUB_REF_NAME: branch,
  GITHUB_SHA: commit,
  GITHUB_STEP_SUMMARY: summary,
  CLOUDFLARE_ACCOUNT_ID: account,
  CLOUDFLARE_API_TOKEN: token,
  CATALOG_STAGING_PUBLISHABLE_KEY: catalogKey,
} = process.env;
assert.ok(
  [
    stagingBranch,
    'migracion/fase-1-base-web',
    'migracion/fase-2-backups-supabase',
    'migracion/fase-3-contratos-supabase',
    'migracion/fase-4-dominio-typescript',
    'migracion/fase-5-paridad-visual',
    'migracion/fase-6-catalogo-cache',
    'migracion/fase-7-rutas-seo',
    'migracion/fase-8-escaparate',
    'migracion/fase-9-carrito-cotizacion',
    'migracion/fase-10-coordinacion',
    'migracion/fase-11-revision-exportaciones',
    'migracion/fase-12-autenticacion-admin',
    'migracion/fase-13-catalogo-admin',
    'migracion/fase-14-imagenes-admin',
    'migracion/fase-15-ajustes-admin',
    'migracion/fase-16-admin-publico',
    'migracion/fase-17-seguridad',
    'migracion/fase-18-rendimiento',
    'migracion/fase-19-validacion-release',
  ].includes(branch),
  'Rama de despliegue no autorizada.',
);
assert.ok(
  /^[a-f0-9]{40}$/.test(commit ?? ''),
  'Falta el commit para el despliegue.',
);
assert.ok(
  /^[a-f0-9]{32}$/.test(account ?? '') && token,
  'Faltan las credenciales de Cloudflare Pages.',
);

const projectsUrl = `https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects`;
const projectUrl = `${projectsUrl}/${project}`;
const headers = {
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
};
let response = await fetch(projectUrl, { headers });
let result = await response.json();
if (
  response.status === 404 ||
  result.errors?.some(({ code }) => code === 8000007)
) {
  response = await fetch(projectsUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: project, production_branch: stagingBranch }),
  });
  result = await response.json();
}
assert.ok(
  response.ok && result.success,
  `Cloudflare rechazó el acceso al proyecto de pruebas (HTTP ${response.status}).`,
);
assert.equal(result.result.name, project);
assert.equal(result.result.production_branch, stagingBranch);
assert.ok(
  !result.result.source,
  'El proyecto de pruebas debe ser Direct Upload.',
);

const subdomain = result.result.subdomain;
assert.match(subdomain, /^[a-z0-9-]+\.pages\.dev$/);
const stagingUrl = `https://${subdomain}`;
const stagingDatabase = 'https://clvxfpvkufuixfraqwil.supabase.co';

async function configureStagingConsent() {
  const deployment = result.result.deployment_configs.production;
  const names = [
    'CONSENT_STAGING_SUPABASE_URL',
    'CONSENT_STAGING_SUPABASE_SECRET',
    'CONSENT_TURNSTILE_SITE_KEY',
    'CONSENT_TURNSTILE_SECRET',
    'CONSENT_HASH_SECRET',
  ];
  if (names.every((name) => deployment.env_vars?.[name])) {
    const sitekey = deployment.env_vars.CONSENT_TURNSTILE_SITE_KEY.value;
    assert.match(sitekey, /^0x[\w-]+$/u);
    return sitekey;
  }

  const {
    CONSENT_STAGING_SUPABASE_SECRET: databaseKey,
    CONSENT_HASH_SECRET: hashSecret,
  } = process.env;
  assert.ok(
    databaseKey?.startsWith('sb_secret_') && hashSecret?.length >= 32,
    'Faltan los bindings de consentimiento de staging en GitHub.',
  );
  const turnstileEndpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/challenges/widgets`;
  const turnstileHeaders = {
    ...headers,
    Authorization: `Bearer ${process.env.CONSENT_CLOUDFLARE_API_TOKEN || token}`,
  };
  async function callWidget(path, options = {}) {
    const request = await fetch(turnstileEndpoint + path, {
      ...options,
      headers: turnstileHeaders,
      signal: AbortSignal.timeout(8000),
    });
    const body = await request.json();
    assert.ok(
      request.ok && body.success,
      `Cloudflare rechazó la gestión de Turnstile para staging (HTTP ${request.status}). Se requiere Turnstile Sites Write.`,
    );
    return body.result;
  }
  const label = 'Expresiones staging - cotizaciones';
  const widgets = await callWidget(
    '?filter=' + encodeURIComponent('name:' + label),
  );
  const existing = widgets.find((item) => item.name === label);
  const widget = existing
    ? await callWidget('/' + encodeURIComponent(existing.sitekey))
    : await callWidget('', {
        method: 'POST',
        body: JSON.stringify({
          name: label,
          domains: [subdomain],
          mode: 'managed',
        }),
      });
  assert.deepEqual(widget.domains, [subdomain]);
  assert.equal(widget.mode, 'managed');
  assert.ok(
    widget.sitekey?.startsWith('0x') && widget.secret?.startsWith('0x'),
  );

  const plain = (value) => ({ type: 'plain_text', value });
  const secret = (value) => ({ type: 'secret_text', value });
  const envVars = {
    CONSENT_STAGING_SUPABASE_URL: plain(stagingDatabase),
    CONSENT_TURNSTILE_SITE_KEY: plain(widget.sitekey),
    CONSENT_STAGING_SUPABASE_SECRET: secret(databaseKey),
    CONSENT_TURNSTILE_SECRET: secret(widget.secret),
    CONSENT_HASH_SECRET: secret(hashSecret),
  };
  const patch = await fetch(projectUrl, {
    method: 'PATCH',
    headers,
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      deployment_configs: {
        production: {
          env_vars: envVars,
          wrangler_config_hash: deployment.wrangler_config_hash,
        },
      },
    }),
  });
  assert.ok(
    patch.ok && (await patch.json()).success,
    `Cloudflare rechazó los bindings de staging (HTTP ${patch.status}).`,
  );
  console.log('Turnstile y bindings configurados para el dominio de staging.');
  return widget.sitekey;
}

const stagingSitekey =
  branch === stagingBranch ? await configureStagingConsent() : null;

function upload({ directory = 'dist', targetBranch = branch, message } = {}) {
  assert.ok(
    catalogKey?.startsWith('sb_publishable_'),
    'Falta la clave pública de Supabase de staging.',
  );
  const app = fileURLToPath(new URL('../', import.meta.url));
  const config = join(app, 'wrangler.json');
  const vars = {
    CATALOG_SUPABASE_URL: 'https://clvxfpvkufuixfraqwil.supabase.co',
    CATALOG_PUBLISHABLE_KEY: catalogKey,
    ...(process.env.CATALOG_PAUSE_UPLOADS === '1'
      ? { CATALOG_PAUSE_UPLOADS: '1' }
      : {}),
  };
  writeFileSync(
    config,
    JSON.stringify({
      name: project,
      pages_build_output_dir: resolve(app, directory),
      compatibility_date: '2026-11-30',
      vars,
      env: {
        preview: { vars },
        production: {
          vars: {
            ...vars,
            ...(stagingSitekey
              ? {
                  CONSENT_STAGING_SUPABASE_URL: stagingDatabase,
                  CONSENT_TURNSTILE_SITE_KEY: stagingSitekey,
                }
              : {}),
          },
        },
      },
    }),
    { mode: 0o600, flag: 'wx' },
  );
  let output;
  try {
    output = execFileSync(
      'pnpm',
      [
        'exec',
        'wrangler',
        'pages',
        'deploy',
        directory,
        '--project-name',
        project,
        '--branch',
        targetBranch,
        '--commit-hash',
        commit,
        '--commit-dirty=false',
        ...(message ? ['--commit-message', message] : []),
      ],
      {
        cwd: app,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
      },
    );
  } finally {
    unlinkSync(config);
  }
  const deploymentUrl = output.match(
    /(?:Take a peek over at|Visit your deployment at) (https:\/\/[a-z0-9.-]+\.pages\.dev)/i,
  )?.[1];
  assert.ok(
    deploymentUrl && new URL(deploymentUrl).hostname.endsWith(`.${subdomain}`),
    'Cloudflare no informó la URL única del despliegue.',
  );

  console.log(`Cloudflare Pages publicó ${deploymentUrl}`);
  return deploymentUrl;
}

async function requireAccess(url) {
  const response = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
  });
  const location = new URL(response.headers.get('Location') ?? url, url);
  assert.ok(
    [301, 302, 303, 307, 308].includes(response.status) &&
      location.protocol === 'https:' &&
      (location.hostname.endsWith('.cloudflareaccess.com') ||
        location.origin === url.origin) &&
      location.pathname.startsWith('/cdn-cgi/access/login'),
    `Cloudflare Access debe proteger ${url.pathname} en staging.`,
  );
  await response.body?.cancel();
}

async function verifyPage(url, status, heading) {
  const page = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(
    page.status,
    status,
    `Estado HTTP incorrecto en ${url.pathname}`,
  );
  assert.match(page.headers.get('x-robots-tag') ?? '', /noindex/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.match(
    page.headers.get('content-security-policy') ?? '',
    /frame-ancestors 'none'/,
  );
  if (url.pathname.startsWith('/admin/')) {
    assert.match(page.headers.get('cache-control') ?? '', /no-store/);
  }
  const html = await page.text();
  assert.ok(html.includes(heading), `Contenido inesperado en ${url.pathname}`);
  assert.ok(
    !html.includes('.supabase.co'),
    `Supabase apareció en ${url.pathname}`,
  );
  console.log(`Verificado ${status} ${url}`);
}

async function verifyPages(base) {
  for (const [path, status, heading] of [
    ['/', 200, 'Expresiones'],
    ['/admin/', 200, 'Administración'],
    ['/ruta-de-verificacion-inexistente/', 404, 'Página no encontrada'],
  ]) {
    for (let attempt = 1; attempt <= 24; attempt++) {
      try {
        const url = new URL(path, base);
        if (url.origin === stagingUrl && path === '/admin/')
          await requireAccess(url);
        else await verifyPage(url, status, heading);
        break;
      } catch (error) {
        if (attempt === 24) throw error;
        if (attempt === 1)
          console.log(`Esperando propagación de ${new URL(path, base)}.`);
        await delay(5000);
      }
    }
  }
  const consentUrl = new URL('/api/consent', base);
  // Pages can publish the static assets before the Functions route reaches the edge.
  for (let attempt = 1; attempt <= 24; attempt++) {
    const blocked = await fetch(consentUrl, {
      method: 'POST',
      body: '{}',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://example.invalid',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    const routePropagationPending =
      blocked.status === 404 || blocked.status === 405;
    if (!routePropagationPending || attempt === 24) {
      assert.equal(
        blocked.status,
        403,
        'La Function debe rechazar solicitudes de otro origen.',
      );
      assert.equal(blocked.headers.get('Cache-Control'), 'no-store');
      console.log(`Function verificada 403 ${consentUrl}`);
      break;
    }
    if (attempt === 1)
      console.log(`Esperando propagación de Functions en ${consentUrl}.`);
    await delay(5000);
  }
  const catalogUrl = new URL('/api/catalog', base);
  for (let attempt = 1; attempt <= 12; attempt++) {
    const response = await fetch(catalogUrl, {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok && attempt < 12) {
      await response.body?.cancel();
      await delay(5000);
      continue;
    }
    assert.equal(response.status, 200);
    const tag = response.headers.get('ETag');
    const document = await response.json();
    if (!Array.isArray(document.products) && attempt < 12) {
      await delay(5000);
      continue;
    }
    assert.ok(Number.isSafeInteger(document.version) && document.version >= 0);
    const versionTag = `"catalog-v2-${document.version}"`;
    assert.equal(tag?.replace(/^W\//u, ''), versionTag);
    const product = document.items.find(
      ({ id }) => id === 'fase6-muestra-catalogo',
    );
    assert.ok(product);
    const item = document.products.find(({ id }) => id === product.id);
    assert.ok(item);
    assert.deepEqual(
      item.variants.map(({ id }) => id),
      ['marfil', 'vinotinto'],
    );
    assert.ok(
      item.variants[1].priceTiers.some(
        ({ minQuantity, unitPriceCents }) =>
          minQuantity === 12 && unitPriceCents === 1075,
      ),
    );
    const unchanged = await fetch(catalogUrl, {
      headers: { 'If-None-Match': tag },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    const cache = unchanged.headers.get('X-Catalog-Cache');
    const conditionalTag = unchanged.headers.get('ETag')?.replace(/^W\//u, '');
    const renewed =
      unchanged.status === 200 &&
      /^"catalog-v2-\d+"$/u.test(conditionalTag ?? '') &&
      conditionalTag !== versionTag;
    // Al revalidar una copia vencida, el edge puede publicar una revisión nueva entre lecturas.
    if (
      (unchanged.status === 404 ||
        (unchanged.status === 304 && cache !== 'hit') ||
        renewed) &&
      attempt < 12
    ) {
      await unchanged.body?.cancel();
      await delay(5000);
      continue;
    }
    assert.equal(unchanged.status, 304);
    assert.equal(await unchanged.text(), '');
    assert.equal(conditionalTag, versionTag);
    assert.equal(cache, 'hit');
    const freshFor = Number(unchanged.headers.get('X-Catalog-Fresh-For-Ms'));
    assert.ok(freshFor > 0 && freshFor <= 50_000);
    const photos = await Promise.all(
      [product.thumbnail, product.detail].map((path) => {
        assert.match(path, /^\/media\/catalog\/products\/fase6-qa\//u);
        return fetch(new URL(path, base), {
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
      }),
    );
    if (photos.some((photo) => photo.status === 404) && attempt < 12) {
      await Promise.all(photos.map((photo) => photo.body?.cancel()));
      await delay(5000);
      continue;
    }
    for (const photo of photos) {
      assert.equal(photo.status, 200);
      assert.equal(photo.headers.get('Content-Type'), 'image/webp');
      assert.match(
        photo.headers.get('Cache-Control') ?? '',
        /max-age=31536000, immutable/u,
      );
      const bytes = Buffer.from(await photo.arrayBuffer());
      assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP');
    }
    await verifyCoordination(base, item);
    await verifyConsentAvailability(base);
    await verifyAdminAvailability(base);
    console.log(`Catálogo verificado 200 → 304 ${catalogUrl}`);
    console.log('Miniatura y detalle WebP verificados con caché inmutable.');
    break;
  }

  for (const [path, status, needle] of [
    ['/ayuda/', 200, 'Guía de Jashy'],
    ['/privacidad/', 200, 'Política de Privacidad'],
    ['/carrito/', 200, 'Cargando el carrito'],
    ['/cotizacion/', 200, 'Cargando el carrito'],
    ['/producto/cinta-satinada-100m/', 404, 'Producto no disponible'],
    ['/producto/fase6-muestra-catalogo/', 200, 'Cinta de prueba del catálogo'],
    ['/sitemap.xml', 200, '/producto/fase6-muestra-catalogo/'],
    ['/producto/producto-que-no-existe-qa/', 404, 'Producto no disponible'],
  ]) {
    for (let attempt = 1; attempt <= 12; attempt++) {
      const page = await fetch(new URL(path, base), {
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      const body = (await page.text()).toLowerCase();
      const matchingPage = body.includes(needle.toLowerCase());
      if ((page.status !== status || !matchingPage) && attempt < 12) {
        await delay(5000);
        continue;
      }
      assert.equal(page.status, status, path);
      assert.ok(matchingPage, path);
      if (path === '/sitemap.xml') {
        assert.ok(
          !body.includes('/admin/'),
          'Administración apareció en el sitemap.',
        );
      } else {
        assert.match(page.headers.get('X-Robots-Tag') ?? '', /noindex/u);
        if (status === 200)
          assert.ok(
            body.includes(
              `<link rel="canonical" href="https://expresiones-astro-staging.pages.dev${path}"`,
            ),
            path,
          );
      }
      break;
    }
  }
  const deepLink = new URL(
    '/producto/fase6-muestra-catalogo/?opcion=vinotinto',
    base,
  );
  for (let attempt = 1; attempt <= 12; attempt++) {
    const variantPage = await fetch(deepLink, {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    const variantHtml = await variantPage.text();
    if (
      (variantPage.status !== 200 ||
        !variantHtml.includes('data-initial-option="vinotinto"')) &&
      attempt < 12
    ) {
      await delay(5000);
      continue;
    }
    assert.equal(variantPage.status, 200);
    assert.match(variantHtml, /data-initial-option="vinotinto"/u);
    assert.match(variantHtml, /data-render-key="[0-9a-f]+"/u);
    assert.match(variantHtml, /<strong>S\/ 12\.50<\/strong>/u);
    assert.doesNotMatch(variantHtml, /retirado-qa/u);
    break;
  }
  await Promise.all(
    [
      ['/privacy.html', '/privacidad/'],
      ['/terms.html', '/terminos/'],
      ['/refunds.html', '/reembolsos/'],
      ['/cookies.html', '/cookies/'],
      ['/claims.html', '/libro-de-reclamaciones/'],
    ].map(async ([previous, destination]) => {
      for (let attempt = 1; attempt <= 12; attempt++) {
        const legacy = await fetch(new URL(previous, base), {
          redirect: 'manual',
          signal: AbortSignal.timeout(5000),
        });
        await legacy.body?.cancel();
        if (legacy.status === 404 && attempt < 12) {
          await delay(5000);
          continue;
        }
        assert.equal(legacy.status, 301, previous);
        assert.equal(
          new URL(legacy.headers.get('Location'), base).href,
          new URL(destination, base).href,
          previous,
        );
        break;
      }
    }),
  );
  console.log(
    `Rutas, ficha nueva, sitemap, 404 y compatibilidad legal verificados en ${base}`,
  );
}

async function waitForFunctionRoute(url, options = {}, timeoutMs = 5000) {
  for (let attempt = 1; attempt <= 12; attempt++) {
    const response = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (attempt === 12 || ![404, 405].includes(response.status))
      return response;
    await response.body?.cancel();
    if (attempt === 1)
      console.log(`Esperando propagación de la ruta ${url.pathname}.`);
    await delay(2500);
  }
}

async function verifyCoordination(base, product) {
  const page = await fetch(new URL('/coordinar/', base), {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(page.status, 200);
  assert.match(
    page.headers.get('permissions-policy') ?? '',
    /geolocation=\(self\)/u,
  );
  assert.doesNotMatch(
    page.headers.get('permissions-policy') ?? '',
    /geolocation=\(\)/u,
  );
  const html = await page.text();
  assert.match(html, /frame-src https:\/\/www\.openstreetmap\.org/u);
  assert.doesNotMatch(html, /<iframe|src="[^"]*map\.[^"]+\.js"/u);

  const agencyResponse = await fetch(new URL('/data/shalom.json', base), {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(agencyResponse.status, 200);
  const agencies = await agencyResponse.json();
  assert.ok(agencies.length > 0);

  const variant = product.variants[1];
  const line = { productId: product.id, variantId: variant.id, quantity: 1 };
  const signature = JSON.stringify([
    [
      product.id,
      variant.id,
      1,
      product.name + ' · ' + variant.name,
      variant.sku ?? product.sku,
      product.unitLabel,
      variant.priceOverrideCents ?? product.basePriceCents,
    ],
  ]);
  const send = (selection) =>
    waitForFunctionRoute(new URL('/api/coordination', base), {
      method: 'POST',
      headers: {
        Origin: new URL(base).origin,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ lines: [line], signature, selection }),
    });
  const response = await send();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const options = await response.json();
  const pickup = options.dates.pickup[0];
  const shalom = options.dates.shalom[0];
  assert.ok(
    pickup && shalom,
    'El catálogo sintético requiere fechas de ambos métodos.',
  );
  const recojo = {
    version: options.version,
    date: pickup.date,
    method: 'pickup',
    slot: pickup.slots[0],
    agencyId: '',
  };
  const envio = {
    version: options.version,
    date: shalom.date,
    method: 'shalom',
    slot: '',
    agencyId: agencies[0].id,
  };
  for (const selection of [recojo, envio]) {
    const validated = await send(selection);
    assert.equal(validated.status, 200);
    assert.deepEqual(await validated.json(), { validated: true });
  }
  const rejected = await send({ ...envio, agencyId: 'retirada-qa' });
  assert.equal(rejected.status, 409);
  console.log(
    'Coordinación verificada en Pages con Supabase staging: recojo, Shalom, headers y agencia inválida.',
  );
}

async function verifyConsentAvailability(base) {
  const url = new URL('/api/consent', base);
  const enabled = url.origin === stagingUrl;
  const config = await waitForFunctionRoute(url);
  assert.equal(config.status, enabled ? 200 : 403);
  if (!enabled) return;
  const { sitekey } = await config.json();
  assert.match(sitekey, /^0x[\w-]+$/u);
  const invalid = await waitForFunctionRoute(
    url,
    {
      method: 'POST',
      headers: { Origin: url.origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        context: 'checkout_coordination',
        token: 'token-invalido-de-prueba',
        termsAccepted: true,
        privacyAccepted: true,
      }),
    },
    10_000,
  );
  assert.equal(invalid.status, 403);
  console.log('Turnstile real rechazó un token inválido en staging.');
}

async function verifyAdminAvailability(base) {
  const url = new URL('/api/admin/session', base);
  if (url.origin === stagingUrl) {
    await requireAccess(url);
    console.log(
      'Cloudflare Access intercepta la sesión administrativa en staging.',
    );
    return;
  }
  const response = await waitForFunctionRoute(url);
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('Cache-Control'), 'no-store, private');
  const catalog = await waitForFunctionRoute(
    new URL('/api/admin/catalog', base),
  );
  assert.equal(catalog.status, 403);
  const images = await waitForFunctionRoute(new URL('/api/admin/images', base));
  assert.equal(images.status, 403);
  const settings = await waitForFunctionRoute(
    new URL('/api/admin/settings', base),
  );
  assert.equal(settings.status, 403);
  const delivery = await waitForFunctionRoute(
    new URL('/api/admin/settings?section=delivery', base),
  );
  assert.equal(delivery.status, 403);
  assert.match(
    delivery.headers.get('Content-Security-Policy') ?? '',
    /frame-src 'none'/u,
  );
  const encoder = await waitForFunctionRoute(
    new URL('/admin/imaging/webp_enc.wasm', base),
  );
  assert.equal(encoder.status, 403);
  const external = await waitForFunctionRoute(url, {
    method: 'POST',
    headers: {
      Origin: 'https://externo.invalid',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'logout' }),
  });
  assert.equal(external.status, 403);
  console.log(
    'Sesión administrativa anónima y origen externo verificados en Pages.',
  );
}

// El primer preview de un proyecto vacío puede llegar antes que su certificado wildcard.
if (
  branch !== stagingBranch &&
  result.result.canonical_deployment?.environment !== 'production'
) {
  const directory = mkdtempSync(
    join(tmpdir(), 'expresiones-staging-bootstrap-'),
  );
  try {
    writeFileSync(
      join(directory, 'index.html'),
      '<!doctype html><html lang="es-PE"><meta charset="UTF-8"><title>Staging de Expresiones</title><h1>Staging de Expresiones</h1></html>',
    );
    writeFileSync(
      join(directory, '_headers'),
      [
        '/*',
        '  X-Robots-Tag: noindex, nofollow',
        '  X-Content-Type-Options: nosniff',
        "  Content-Security-Policy: default-src 'none'; frame-ancestors 'none'",
        '',
      ].join('\n'),
    );
    upload({
      directory,
      targetBranch: stagingBranch,
      message: 'Inicialización de staging sin aplicación',
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (branch === stagingBranch) {
  for (const path of ['/admin/', '/api/admin/session'])
    await requireAccess(new URL(path, stagingUrl));
}

const deploymentUrl = upload();
await verifyPages(deploymentUrl);
if (branch !== stagingBranch) await configureStagingConsent();

if (branch === stagingBranch) {
  const readyDeployment = async (url) => {
    for (let attempt = 0; attempt < 12; attempt++) {
      const current = await fetch(projectUrl, { headers });
      assert.ok(
        current.ok,
        `No se pudo consultar el staging (HTTP ${current.status}).`,
      );
      const { result: info } = await current.json();
      if (info.canonical_deployment?.url === url)
        return info.canonical_deployment;
      if (attempt < 11) await delay(2500);
    }
    throw new Error(`El staging no confirmó ${url} como despliegue activo.`);
  };

  const baseline = await readyDeployment(deploymentUrl);
  await verifyPages(stagingUrl);
  const replacement = upload();
  assert.notEqual(
    replacement,
    deploymentUrl,
    'El ensayo requiere dos despliegues distintos.',
  );
  await readyDeployment(replacement);
  const rollback = await fetch(
    `${projectUrl}/deployments/${baseline.id}/rollback`,
    {
      method: 'POST',
      headers,
    },
  );
  assert.ok(
    rollback.ok && (await rollback.json()).success,
    `Falló el rollback de staging (HTTP ${rollback.status}).`,
  );
  await readyDeployment(deploymentUrl);
  await verifyPages(stagingUrl);
  console.log(
    `Rollback de staging comprobado: ${replacement} → ${deploymentUrl}`,
  );
}

if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `url=${deploymentUrl}\n`);

if (summary)
  appendFileSync(
    summary,
    `Cloudflare Pages verificado para \`${commit}\`\n\n[Despliegue](${deploymentUrl})\n`,
  );
