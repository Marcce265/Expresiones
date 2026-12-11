import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../', import.meta.url));
const { input } = JSON.parse(
  await readFile(
    new URL(
      '../../../../docs/migracion/fixtures/fase-4/catalog.json',
      import.meta.url,
    ),
    'utf8',
  ),
);

test(
  'Pages verifica caché del catálogo y revalidación de coordinación en origen',
  { timeout: 105_000 },
  async (t) => {
    let reads = 0;
    let offline = false;
    input.settings.texts['home.title'] = 'Tienda <sol> & flores';
    input.settings.texts['home.heroImage'] = 'demo/portada.webp';
    input.settings.texts['help.contactButton'] = 'Contacto QA';
    input.settings.texts['quote.emptyTitle'] = 'Carrito sin flores';
    input.settings.whatsappNumber = '51900000001';
    input.capacity.minimumLeadDays = 5;
    const source = createServer(async (request, response) => {
      if (request.url !== '/rest/v1/rpc/get_public_storefront_snapshot_v1') {
        response.writeHead(404).end();
        return;
      }
      reads++;
      if (offline) return response.writeHead(503).end();
      await delay(600);
      response
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify(input));
    });
    source.listen(54321, '127.0.0.1');
    await once(source, 'listening');
    t.after(() => {
      source.close();
      source.closeAllConnections();
    });

    const state = await mkdtemp(join(tmpdir(), 'expresiones-pages-test-'));
    const worker = spawn(
      join(app, 'node_modules/.bin/wrangler'),
      [
        'pages',
        'dev',
        'dist',
        '--ip',
        '127.0.0.1',
        '--port',
        '0',
        '--compatibility-date',
        '2026-05-20',
        '--persist-to',
        state,
        '--binding',
        'CATALOG_SUPABASE_URL=http://127.0.0.1:54321',
        '--binding',
        'CATALOG_PUBLISHABLE_KEY=sb_publishable_fixture',
      ],
      { cwd: app, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let logs = '';
    const exited = once(worker, 'exit');
    t.after(async () => {
      worker.kill();
      await exited;
      await rm(state, { recursive: true, force: true });
    });

    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Pages no arrancó.\n${logs}`)),
        20_000,
      );
      function append(chunk) {
        logs += chunk;
        const address = logs.match(
          /Ready on (http:\/\/127\.0\.0\.1:\d+)/u,
        )?.[1];
        if (address) {
          clearTimeout(timer);
          resolve(address);
        }
      }
      worker.stdout.on('data', append);
      worker.stderr.on('data', append);
      exited.then(() => {
        clearTimeout(timer);
        reject(new Error(`Pages se detuvo.\n${logs}`));
      }, reject);
    });

    const catalog = new URL('/api/catalog', url);
    const responses = await Promise.all(
      Array.from({ length: 10 }, () => fetch(catalog)),
    );
    for (const response of responses) {
      assert.equal(response.status, 200, logs);
      assert.equal((await response.json()).version, input.contentVersion);
    }
    assert.ok(
      responses.filter(
        (response) => response.headers.get('X-Catalog-Cache') === 'miss',
      ).length >= 2,
    );
    const unchanged = await fetch(catalog, {
      headers: { 'If-None-Match': `"catalog-v2-${input.contentVersion}"` },
    });
    assert.equal(unchanged.status, 304);
    assert.equal(unchanged.headers.get('X-Catalog-Cache'), 'hit');
    const lifetime = Number(unchanged.headers.get('X-Catalog-Fresh-For-Ms'));
    assert.ok(lifetime > 0 && lifetime <= 50_000);
    assert.equal(await unchanged.text(), '');
    assert.equal(unchanged.headers.get('X-Frame-Options'), 'DENY');
    assert.match(
      unchanged.headers.get('Content-Security-Policy') ?? '',
      /frame-ancestors 'none'/u,
    );

    assert.equal(reads, 1);

    const product = new URL('/producto/papel-qa/', url);
    const answer = await fetch(product);
    assert.equal(answer.status, 200, logs);
    assert.match(answer.headers.get('X-Robots-Tag') ?? '', /noindex/u);
    const article = await answer.text();
    assert.match(
      article,
      /<link rel="canonical" href="https:\/\/expresiones-astro-staging\.pages\.dev\/producto\/papel-qa\/"/u,
    );
    assert.match(article, /<h1 data-product-label>[^<]+<\/h1>/u);
    assert.match(article, /"@type":"Product"/u);
    assert.doesNotMatch(
      article,
      /SEO_PRODUCT_|ficha-del-catalogo|aggregateRating|InStock/u,
    );
    const variant = await fetch(
      new URL('/producto/papel-qa/?opcion=azul', url),
    );
    assert.equal(variant.status, 200);
    const selected = await variant.text();
    assert.match(selected, /data-initial-option="azul"/u);
    assert.match(selected, /data-render-key="[0-9a-f]+"/u);
    assert.match(selected, /src="\/media\/catalog\/demo\/azul\.webp"/u);
    assert.doesNotMatch(
      selected,
      /src="\/media\/catalog\/demo\/amarillo\.webp"/u,
    );
    const head = await fetch(product, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    const missing = await fetch(new URL('/producto/inexistente-qa/', url));
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /Producto no disponible/u);
    const template = await fetch(new URL('/plantilla-interna/producto/', url));
    assert.equal(template.status, 404);
    assert.doesNotMatch(await template.text(), /SEO_PRODUCT_/u);

    const sitemap = await fetch(new URL('/sitemap.xml', url));
    const xml = await sitemap.text();
    assert.match(xml, /\/producto\/papel-qa\/<\/loc>/u);
    assert.doesNotMatch(xml, /\/producto\/cinta-satinada-100m\/<\/loc>/u);
    const retired = await fetch(
      new URL('/producto/cinta-satinada-100m/', url),
      {
        headers: { 'If-None-Match': '*', Range: 'bytes=0-30' },
      },
    );
    assert.equal(retired.status, 404);
    assert.doesNotMatch(await retired.text(), /CINTA SATINADA 100 M/u);
    const retiredHead = await fetch(
      new URL('/producto/cinta-satinada-100m/', url),
      { method: 'HEAD' },
    );
    assert.equal(retiredHead.status, 404);
    assert.equal(await retiredHead.text(), '');
    assert.doesNotMatch(xml, /\/admin\//u);
    assert.equal(reads, 1);

    const page = await fetch(new URL('/coordinar/', url));
    assert.equal(page.status, 200);
    const csp = page.headers.get('Content-Security-Policy') ?? '';
    assert.match(csp, /frame-src https:\/\/www\.openstreetmap\.org/u);
    assert.match(csp, /object-src 'none'/u);
    assert.match(csp, /base-uri 'self'/u);
    assert.doesNotMatch(csp, /'unsafe-inline'|'unsafe-eval'/u);

    assert.match(
      page.headers.get('permissions-policy') ?? '',
      /geolocation=\(self\)/u,
    );
    assert.doesNotMatch(
      page.headers.get('permissions-policy') ?? '',
      /geolocation=\(\)/u,
    );
    const home = await fetch(url);
    assert.match(
      home.headers.get('permissions-policy') ?? '',
      /geolocation=\(\)/u,
    );

    const homepage = await home.text();
    assert.match(homepage, /Tienda &lt;sol&gt; &amp; <em>flores<\/em>/u);
    assert.match(homepage, /href="\/producto\/papel-qa\/\?opcion=azul"/u);
    assert.doesNotMatch(homepage, /CINTA SATINADA 100 M/u);
    const catalogPage = await fetch(
      new URL('/catalogo/papel-coreano/?q=PAPEL', url),
    );
    assert.match(await catalogPage.text(), /data-quick-product="papel-qa"/u);
    const help = await fetch(new URL('/ayuda/', url));
    const helpHtml = await help.text();
    assert.match(helpHtml, /href="https:\/\/wa\.me\/51900000001"/u);
    assert.match(
      helpHtml,
      /data-store-copy="help.contactButton">Contacto QA<\/span>/u,
    );
    const cart = await fetch(new URL('/carrito/', url));
    assert.match(
      await cart.text(),
      /data-order-copy="[^"]*Carrito sin flores/u,
    );
    // Serving edited HTML reuses the same cached snapshot.
    assert.equal(reads, 1);

    const latest = await (await fetch(catalog)).json();
    assert.equal(latest.home.hero, '/media/catalog/demo/portada.webp');
    assert.equal(latest.home['home.heroImage'], undefined);
    const material = latest.products.find(({ id }) => id === 'papel-qa');
    const azul = material.variants.find(({ id }) => id === 'azul');
    const tiers = azul.priceTiers.length
      ? azul.priceTiers
      : material.priceTiers;
    const unitPrice =
      tiers.find(({ minQuantity }) => minQuantity === 1)?.unitPriceCents ??
      azul.priceOverrideCents ??
      material.basePriceCents;
    const body = {
      lines: [{ productId: material.id, variantId: azul.id, quantity: 1 }],
      signature: JSON.stringify([
        [
          material.id,
          azul.id,
          1,
          material.name + ' · ' + azul.name,
          azul.sku ?? material.sku,
          material.unitLabel,
          unitPrice,
        ],
      ]),
    };
    const coordination = new URL('/api/coordination', url);
    const post = (value) =>
      fetch(coordination, {
        method: 'POST',
        headers: { Origin: url, 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      });
    const first = await post(body);
    assert.equal(first.status, 200, logs);
    assert.equal(first.headers.get('Cache-Control'), 'no-store');
    const options = await first.json();
    const date = options.dates.pickup[0];
    assert.ok(date);
    const today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Lima',
    }).format();
    assert.ok(Date.parse(date.date) - Date.parse(today) >= 5 * 86_400_000);
    const selection = {
      version: options.version,
      method: 'pickup',
      date: date.date,
      slot: date.slots[0],
      agencyId: '',
    };
    assert.deepEqual(await (await post({ ...body, selection })).json(), {
      validated: true,
    });
    assert.equal(
      (await post({ ...body, selection: { ...selection, slot: '00:00' } }))
        .status,
      409,
    );
    assert.equal(
      reads,
      4,
      'Cada comprobación leyó el origen y no la caché del catálogo',
    );
    const exportBody = {
      ...body,
      selection,
      issuedAt: Date.now(),
      customization: ['Detalle sintético'],
      contacts: {
        name: 'Ana',
        surname: 'Pruebas',
        phone: '900000000',
        dni: '',
        note: 'Cotización sintética',
        customFields: {},
      },
    };
    for (const format of ['pdf', 'xlsx']) {
      const file = await fetch(
        new URL('/api/quote-file?format=' + format, url),
        {
          method: 'POST',
          headers: { Origin: url, 'Content-Type': 'application/json' },
          body: JSON.stringify(exportBody),
        },
      );
      assert.equal(file.status, 200, logs);
      assert.equal(file.headers.get('Cache-Control'), 'no-store, private');
      const content = Buffer.from(await file.arrayBuffer());
      if (format === 'pdf') {
        const written = execFileSync('pdftotext', ['-', '-'], {
          input: content,
          encoding: 'utf8',
        });
        assert.match(written, /Cotización sintética/u);
        assert.match(written, /Recojo gratis/u);
      } else {
        assert.equal(content.subarray(0, 4).toString('hex'), '504b0304');
      }
    }
    assert.equal(reads, 6);

    // La interrupción vive exclusivamente en este origen sintético. Se deja vencer el TTL real.
    const expires = Number(
      (await fetch(catalog)).headers.get('X-Catalog-Fresh-For-Ms'),
    );
    offline = true;
    await delay(expires + 100);
    const stale = await fetch(catalog);
    assert.equal(stale.headers.get('X-Catalog-Cache'), 'stale');
    assert.equal((await stale.json()).version, input.contentVersion);
    const retained = await fetch(product);
    assert.equal(retained.status, 200);
    assert.match(await retained.text(), /data-item-id="papel-qa"/u);
    const stillUnavailable = await fetch(
      new URL('/producto/cinta-satinada-100m/', url),
    );
    assert.equal(stillUnavailable.status, 404);
    const conditional = await fetch(catalog, {
      headers: { 'If-None-Match': unchanged.headers.get('ETag') },
    });
    assert.equal(conditional.status, 304);
    assert.equal(await conditional.text(), '');
    assert.ok(reads > 6);
    const sitemapAfterOutage = await fetch(new URL('/sitemap.xml', url)).then(
      (response) => response.text(),
    );
    assert.equal(sitemapAfterOutage, xml);
  },
);
