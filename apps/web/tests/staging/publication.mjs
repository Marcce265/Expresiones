import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const dataSla = 60_000;
const seoSla = 900_000;
const retainedSlug = 'fase6-muestra-catalogo';
const encode = (document) =>
  "convert_from(decode('" +
  Buffer.from(JSON.stringify(document)).toString('hex') +
  "','hex'),'UTF8')::jsonb";
const form = (version, values) =>
  new URLSearchParams({ version: String(version), action: 'save', ...values });
const binary = (file) => {
  const bytes = readFileSync(
    new URL('../fixtures/imaging/' + file, import.meta.url),
  );
  const length = Buffer.alloc(4);
  length.writeUInt32BE(bytes.length);
  return { bytes, body: Buffer.concat([length, bytes, bytes]) };
};

export async function verifyPublication({
  admin,
  account,
  app,
  site,
  rest,
  server,
  publishable,
  sql,
  read,
  local,
}) {
  const token = randomBytes(6).toString('hex');
  const original = 'fase16-prueba-' + token;
  const current = original + '-editada';
  const name = 'Flor de ensayo ' + token;
  const renamed = 'Flor editada ' + token;
  const description = 'Descripción actualizada ' + token;
  const heroTitle = 'Portada de ensayo ' + token;
  const owner = "'" + account.id + "'::uuid";
  assert.match(account.id, /^[a-f0-9-]{36}$/u);
  const config = () =>
    read(`select
    (select data from public.site_settings where id='public') as settings,
    (select data from public.availability where id='public') as capacity,
    (select sort_order from public.families where slug='${retainedSlug}') as sort_order,
    (select version from public.catalog_metadata where id='public') as revision`)[0];
  const before = config();
  const version = () =>
    read("select version from public.catalog_metadata where id='public'")[0]
      .version;
  const objects = () =>
    read(
      `select name from storage.objects where bucket_id='catalog' and owner_id=${owner}::text and name like 'admin-images/v1/%'`,
    ).map(({ name }) => name);
  const dbSnapshot = async () =>
    request(rest + '/rest/v1/rpc/get_public_storefront_snapshot_v1', {
      headers: { apikey: publishable },
    }).then((response) => response.json());
  function request(url, opts = {}) {
    return fetch(url, {
      ...opts,
      signal: AbortSignal.timeout(7000),
      redirect: 'error',
    });
  }
  async function within(start, label, check, budget = dataSla) {
    let last;
    while (Date.now() - start < budget) {
      try {
        if (await check()) {
          const elapsed = Date.now() - start;
          assert.ok(elapsed <= budget, label + ' superó el SLA');
          console.log(label + ': ' + elapsed + ' ms (desde el guardado).');
          return;
        }
      } catch (error) {
        last = error;
      }
      await delay(1500);
    }
    throw new Error(label + ' superó el SLA de ' + budget + ' ms.', {
      cause: last,
    });
  }
  async function mutation(label, operation, expected = 303) {
    const previous = version();
    const start = Date.now();
    const result = await operation(previous);
    assert.equal(result.status, expected, label + ' HTTP');
    const data = expected === 200 ? await result.json() : null;
    assert.equal(
      version(),
      previous + 1,
      label + ' debe publicar exactamente una revisión',
    );
    return { start, revision: previous + 1, data };
  }
  async function publicData({ revision, start }, label, check) {
    await within(start, label, async () => {
      if (local) {
        const snapshot = await dbSnapshot();
        return snapshot.contentVersion === revision && check(snapshot);
      }
      const response = await request(site + '/api/catalog');
      assert.ok(response.ok);
      assert.equal(response.headers.get('set-cookie'), null);
      assert.doesNotMatch(
        response.headers.get('vary') ?? '',
        /cookie|authorization/iu,
      );
      const text = await response.text();
      assert.doesNotMatch(
        text,
        /actor_email|reservedPointsByDate|admin_audit_logs|reason|auth\.users|realtime|Motivo interno QA/u,
      );
      const catalog = JSON.parse(text);
      return catalog.version === revision && check(catalog);
    });
  }
  const details = (catalog, slug) => {
    if (!local) return catalog.products.find(({ id }) => id === slug);
    const product = catalog.families.find((record) => record.slug === slug);
    if (!product) return undefined;
    return {
      name: product.name,
      description: product.description,
      basePriceCents: Math.round(100 * Number(product.base_price)),
      isFeatured: product.featured,
      thumbnailUrl: product.cover_thumb_path,
      imageUrl: product.cover_detail_path,
      priceTiers: catalog.familyPriceTiers
        .filter((row) => row.family_id === product.id)
        .map((row) => ({
          minQuantity: row.min_qty,
          unitPriceCents: Math.round(100 * Number(row.unit_price)),
        })),
      variants: catalog.variants
        .filter((row) => row.family_id === product.id)
        .map((row) => ({
          id: row.slug,
          isActive: true,
          priceTiers: catalog.variantPriceTiers
            .filter((tier) => tier.variant_id === row.id)
            .map((tier) => ({
              minQuantity: tier.min_qty,
              unitPriceCents: Math.round(100 * Number(tier.unit_price)),
            })),
        })),
    };
  };
  async function publicDetails(publication, slug, title, description) {
    if (local) return;
    await within(
      publication.start,
      'Ficha HTML y sitemap de ' + slug,
      async () => {
        const [product, index, module] = await Promise.all([
          request(site + '/producto/' + slug + '/?opcion=marfil'),
          request(site + '/sitemap.xml'),
          request(site + '/catalogo/materiales/'),
        ]);
        assert.equal(product.status, 200);
        const html = await product.text();
        assert.match(html, /data-product-schema/u);
        assert.ok(
          html.includes(
            'https://expresiones-astro-staging.pages.dev/producto/' +
              slug +
              '/',
          ),
        );
        return (
          html.toUpperCase().includes(title.toUpperCase()) &&
          (!description ||
            html.toUpperCase().includes(description.toUpperCase())) &&
          (await index.text()).includes('/producto/' + slug + '/</loc>') &&
          (await module.text()).includes('data-quick-product="' + slug + '"')
        );
      },
      dataSla,
    );
  }
  function productForm(
    revision,
    {
      id = original,
      previous = '',
      title = name,
      summary = 'Descripción inicial ' + token,
      price = '12.75',
      tier = '11.25',
      refs = [],
    } = {},
  ) {
    return form(revision, {
      reference: previous,
      'f.id': id,
      'f.name': title,
      'f.category': 'materials',
      'f.sku': original.toUpperCase(),
      'f.unitLabel': 'rollo',
      'f.basePrice': price,
      'f.description': summary,
      'f.stock': '30',
      'f.stockStatus': 'in_stock',
      'f.isActive': previous ? 'true' : '',
      'f.isFeatured': 'true',
      'f.leadDays': '0',
      'f.productionPoints': '0',
      'f.attributes': '{}',
      'f.tags': 'ensayo',
      't.count': '1',
      't.0.minQuantity': '12',
      't.0.unitPrice': tier,
      'v.count': '3',
      ...Object.fromEntries(
        ['marfil', 'coral', 'reservada'].flatMap((id, index) =>
          Object.entries({
            id,
            name: id,
            reference: refs[index] ?? '',
            sku: original.toUpperCase() + '-' + id.toUpperCase(),
            stock: '30',
            stockStatus: 'in_stock',
            isActive: index < 2 ? 'true' : '',
            attributes: '{}',
            't.count': index === 0 ? '1' : '0',
            ...(index === 0
              ? { 't.0.minQuantity': '6', 't.0.unitPrice': '10.25' }
              : {}),
          }).map(([key, value]) => ['v.' + index + '.' + key, value]),
        ),
      ),
    });
  }

  const state = (revision, id, action) =>
    admin.catalog('', form(revision, { id, category: 'materials', action }));
  const media = (revision, id, fixture) =>
    admin.images('?family=' + id + '&version=' + revision, fixture.body);
  const refs = () =>
    read(
      `select v.slug,v.id from public.variants v join public.families f on f.id=v.family_id where f.slug='${original}' order by case v.slug when 'marfil' then 1 when 'coral' then 2 else 3 end`,
    ).map(({ id }) => id);

  async function verifyPhoto(publication, image, fixture) {
    await within(
      publication.start,
      'Imagen nueva por el origen público',
      async () => {
        const base = local
          ? rest + '/storage/v1/object/public/catalog/'
          : site + '/media/catalog/';
        for (const path of [image.thumbnail, image.detail]) {
          const response = await request(base + path);
          assert.equal(response.headers.get('content-type'), 'image/webp');
          if (!local)
            assert.equal(
              response.headers.get('cache-control'),
              'public, max-age=31536000, immutable',
            );
          assert.deepEqual(
            Buffer.from(await response.arrayBuffer()),
            fixture.bytes,
          );
        }
        return true;
      },
    );
  }

  try {
    const first = await mutation(
      'Crear familia oculta con variantes y tramos',
      (revision) => admin.catalog('', productForm(revision)),
    );
    assert.ok(
      !(await dbSnapshot()).families.some(({ slug }) => slug === original),
      'El borrador se mantiene privado.',
    );
    assert.equal(refs().length, 3);
    const firstFixture = binary('derivado.webp');
    const upload = await mutation(
      'Cargar foto inicial',
      (revision) => media(revision, original, firstFixture),
      200,
    );
    assert.equal(upload.revision, first.revision + 1);
    const started = await mutation('Publicar el producto', (revision) =>
      state(revision, original, 'restore'),
    );
    await publicData(started, 'Catálogo tras la publicación', (catalog) => {
      const item = details(catalog, original);
      if (!item) return false;
      assert.equal(item.name, local ? name : name.toUpperCase());
      assert.equal(item.basePriceCents, 1275);
      assert.deepEqual(
        item.priceTiers.map(({ minQuantity, unitPriceCents }) => [
          minQuantity,
          unitPriceCents,
        ]),
        [[12, 1125]],
      );
      assert.deepEqual(
        item.variants.map(({ id }) => id),
        ['marfil', 'coral'],
      );
      assert.equal(item.variants[0].priceTiers[0].unitPriceCents, 1025);
      assert.ok(item.imageUrl.endsWith(upload.data.detail));
      return true;
    });
    await publicDetails(started, original, name);
    await verifyPhoto(started, upload.data, firstFixture);
    if (!local) {
      const hot = await request(site + '/api/catalog');
      assert.equal(hot.headers.get('x-catalog-cache'), 'hit');
      const tag = hot.headers.get('etag');
      assert.ok(tag);
      await hot.body?.cancel();
      const unchanged = await request(site + '/api/catalog', {
        headers: { 'If-None-Match': tag },
      });
      assert.equal(unchanged.status, 304);
      assert.equal(await unchanged.text(), '');
      console.log('Caché caliente: HIT y 304 con cuerpo vacío.');
    }
    const variantRefs = refs();
    const changed = await mutation(
      'Cambiar slug, nombre, precio, tramo y descripción',
      (revision) =>
        admin.catalog(
          '',
          productForm(revision, {
            id: current,
            previous: original,
            title: renamed,
            summary: description,
            price: '14.25',
            tier: '12.30',
            refs: variantRefs,
          }),
        ),
    );
    const secondFixture = binary('sin-perdida.webp');
    const replaced = await mutation(
      'Reemplazar foto sin esperar una revalidación',
      (revision) => media(revision, current, secondFixture),
      200,
    );
    assert.equal(replaced.revision, changed.revision + 1);
    assert.notEqual(upload.data.detail, replaced.data.detail);
    await publicData(
      replaced,
      'Dos cambios rápidos en el catálogo',
      (catalog) => {
        assert.equal(details(catalog, original), undefined);
        const item = details(catalog, current);
        assert.equal(item.name, local ? renamed : renamed.toUpperCase());
        assert.equal(
          item.description,
          local ? description : description.toUpperCase(),
        );
        assert.equal(item.basePriceCents, 1425);
        assert.equal(item.priceTiers[0].unitPriceCents, 1230);
        assert.ok(item.imageUrl.endsWith(replaced.data.detail));
        return true;
      },
    );
    await publicDetails(replaced, current, renamed, description);
    await verifyPhoto(replaced, replaced.data, secondFixture);
    await verifyPhoto(replaced, upload.data, firstFixture);
    if (!local) {
      assert.equal(
        (await request(site + '/producto/' + original + '/')).status,
        404,
      );
      assert.ok(
        !(
          await request(site + '/sitemap.xml').then((response) =>
            response.text(),
          )
        ).includes('/producto/' + original + '/<'),
      );
    }

    const reordered = await mutation('Primero en el módulo', (revision) =>
      state(revision, current, 'first'),
    );
    await publicData(reordered, 'Orden actualizado', (catalog) => {
      if (local)
        return (
          catalog.families.find(({ slug }) => slug === current).sort_order === 0
        );
      return (
        catalog.products.filter(({ category }) => category === 'materials')[0]
          .id === current
      );
    });
    const hidden = await mutation('Ocultar el producto', (revision) =>
      state(revision, current, 'hide'),
    );
    await publicData(
      hidden,
      'Exclusión pública',
      (catalog) => !details(catalog, current),
    );
    if (!local) {
      for (const route of ['', '?opcion=marfil']) {
        const page = await request(site + '/producto/' + current + '/' + route);
        assert.equal(page.status, 404);
        assert.ok(
          !(await page.text()).toUpperCase().includes(renamed.toUpperCase()),
        );
      }
      for (const route of ['/', '/catalogo/materiales/', '/sitemap.xml'])
        assert.ok(
          !(
            await request(site + route).then((response) => response.text())
          ).includes(current),
        );
    }
    const restored = await mutation('Restaurar la familia', (revision) =>
      state(revision, current, 'restore'),
    );
    await publicData(
      restored,
      'Restauración pública',
      (catalog) =>
        details(catalog, current)?.name ===
        (local ? renamed : renamed.toUpperCase()),
    );
    await publicDetails(restored, current, renamed, description);

    const newHero = await mutation('Cambiar hero y contacto', (revision) =>
      admin.settings(
        'settings',
        form(revision, {
          whatsapp: '51900000001',
          name: 'Local de ensayo',
          address: 'Dirección de ensayo',
          'home.title': heroTitle,
          'home.heroImage': replaced.data.detail,
        }),
      ),
    );
    const fields = await mutation(
      'Guardar campo obligatorio para recojo',
      (revision) =>
        admin.settings(
          'checkout',
          form(revision, {
            count: '1',
            id0: 'detalle_fase16',
            label0: 'Detalle de ensayo',
            scope0: 'pickup',
            inputType0: 'any',
            enabled0: 'yes',
            required0: 'yes',
          }),
        ),
    );
    assert.equal(fields.revision, newHero.revision + 1);
    const date = read(
      "select ((now() at time zone 'America/Lima')::date+8)::text as day",
    )[0].day;
    const availability = await mutation(
      'Guardar horario, cierre y anticipación',
      (revision) => {
        const calendar = form(revision, {
          horizon: '45',
          lead: '4',
          slots: '09:00 - 10:00',
          count: '1',
          date0: date,
          closed0: 'yes',
          reason0: 'Motivo interno QA',
        });
        for (let day = 1; day <= 7; day++) {
          calendar.append('pickup', String(day));
          calendar.append('shalom', String(day));
          calendar.set('points' + (day - 1), '24');
        }
        return admin.settings('capacity', calendar);
      },
    );
    await publicData(
      availability,
      'Cambios de portada y calendario',
      (catalog) =>
        local
          ? catalog.settings.texts['home.title'] === heroTitle &&
            catalog.capacity.minimumLeadDays === 4 &&
            catalog.capacity.closedDates.includes(date)
          : catalog.home?.title === heroTitle &&
            catalog.home.hero.endsWith(replaced.data.detail),
    );
    if (!local) {
      const signature = JSON.stringify([
        [
          current,
          'marfil',
          1,
          renamed.toUpperCase() + ' · MARFIL',
          original.toUpperCase() + '-MARFIL',
          'ROLLO',
          1425,
        ],
      ]);
      const delivery = await request(site + '/api/coordination', {
        method: 'POST',
        headers: { Origin: site, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lines: [{ productId: current, variantId: 'marfil', quantity: 1 }],
          signature,
        }),
      });
      assert.equal(delivery.status, 200);
      const options = await delivery.json();
      assert.ok(
        options.fields.find(
          (field) => field.id === 'detalle_fase16' && field.required,
        ),
      );
      assert.ok(options.dates.pickup.length > 0);
      assert.ok(
        options.dates.pickup.every(
          (day) =>
            day.date !== date &&
            day.slots.every((slot) => slot === '09:00 - 10:00'),
        ),
      );
      const today = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Lima',
      }).format();
      assert.ok(
        Date.parse(options.dates.pickup[0].date) - Date.parse(today) >=
          4 * 86_400_000,
      );
      await within(availability.start, 'Hero visible en el HTML', async () => {
        const html = await request(site + '/').then((response) =>
          response.text(),
        );
        return (
          html.includes(heroTitle) &&
          html.includes('/media/catalog/' + replaced.data.detail)
        );
      });
      const rebuildStart = Date.now();
      execFileSync(process.execPath, ['scripts/build-catalog-seo.mjs'], {
        cwd: app,
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 180_000,
        env: {
          ...process.env,
          APP_STAGE: 'staging',
          CATALOG_STAGING_PUBLISHABLE_KEY: publishable,
        },
      });
      const html = readFileSync(
        app + 'dist/producto/' + current + '/index.html',
        'utf8',
      );
      assert.match(html, /application\/ld\+json/u);
      assert.ok(
        html.includes(renamed.toUpperCase()) &&
          html.includes(description.toUpperCase()) &&
          html.includes(replaced.data.detail),
      );
      assert.equal(
        existsSync(app + 'dist/producto/' + original + '/index.html'),
        false,
      );
      const xml = readFileSync(app + 'dist/sitemap.xml', 'utf8');
      assert.ok(
        xml.includes('/producto/' + current + '/</loc>') &&
          !xml.includes('/producto/' + original + '/</loc>'),
      );
      assert.ok(Date.now() - restored.start <= seoSla);
      console.log(
        'Reconstrucción estática SEO y sitemap: ' +
          (Date.now() - rebuildStart) +
          ' ms.',
      );
    }
    const rows = read(
      `select resource_type, action, changed_sections from public.admin_audit_logs where actor_id=${owner}`,
    );
    assert.ok(
      rows.some(
        (row) =>
          row.resource_type === 'catalog_product' && row.action === 'create',
      ),
    );
    assert.ok(
      rows.some((row) => row.changed_sections.includes('imagen principal')),
    );
    assert.ok(
      rows.some((row) =>
        row.changed_sections.includes('precio y disponibilidad'),
      ),
    );
    assert.ok(
      rows.some((row) => row.resource_type === 'availability') &&
        rows.some((row) => row.resource_type === 'site_settings'),
    );
  } finally {
    sql(`update public.site_settings set data=${encode(before.settings)} where id='public';
      update public.availability set data=${encode(before.capacity)} where id='public';
      delete from public.families where slug in ('${original}','${current}');
      update public.families set sort_order=${Number(before.sort_order)} where slug='${retainedSlug}';
      delete from public.admin_audit_logs where actor_id=${owner};`);
    const names = objects();
    if (names.length) {
      const removed = await request(rest + '/storage/v1/object/catalog', {
        method: 'DELETE',
        headers: { apikey: server, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: names }),
      });
      assert.equal(removed.status, 200);
      await removed.body?.cancel();
    }
    sql(
      `delete from storefront_private.catalog_image_batches where owner=${owner};`,
    );
    const after = config();
    for (const key of ['settings', 'capacity', 'sort_order'])
      assert.deepEqual(after[key], before[key]);
    assert.deepEqual(objects(), []);
    assert.equal(
      read(
        `select count(*) from public.families where slug in ('${original}','${current}')`,
      )[0].count,
      0,
    );
    console.log(
      'Restaurados los datos de staging. Retirados el producto, sus imágenes y el historial sintético.',
    );
  }
}
