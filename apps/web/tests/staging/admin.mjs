import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { verifyPublication } from './publication.mjs';

const project = 'clvxfpvkufuixfraqwil';
const rest = 'https://' + project + '.supabase.co';
const site = 'https://expresiones-astro-staging.pages.dev';
const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const app = fileURLToPath(new URL('../../', import.meta.url));
const local = process.env.ADMIN_SMOKE_LOCAL_FUNCTION === '1';
const catalog = process.env.ADMIN_SMOKE_CATALOG === '1';
const images = process.env.ADMIN_SMOKE_IMAGES === '1';
const settings = process.env.ADMIN_SMOKE_SETTINGS === '1';
const publication = process.env.ADMIN_SMOKE_PUBLICATION === '1';
const performanceSmoke = process.env.ADMIN_SMOKE_PERFORMANCE === '1';

function cli(args) {
  return execFileSync('npx', ['--offline', 'supabase', ...args], {
    cwd: repo,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const keys = JSON.parse(
  cli([
    'projects',
    'api-keys',
    '--remote=' + project,
    '--reveal',
    '--output',
    'json',
  ]),
);
const values = keys.map(({ api_key }) => api_key);
const server = values.find((key) => key?.startsWith('sb_secret_'));
const publishable = values.find((key) => key?.startsWith('sb_publishable_'));
assert.ok(
  server && publishable,
  'El staging de pruebas requiere un par de claves activo.',
);

function sql(query) {
  cli(['db', 'query', '--remote=' + project, '--yes', query]);
}

const read = (query) =>
  JSON.parse(
    cli([
      'db',
      'query',
      '--remote=' + project,
      '--read-only',
      '--output',
      'json',
      query,
    ]),
  ).rows;

const randomPassword = () => randomBytes(22).toString('hex') + 'R!7';
async function adminAuth(path, method, payload) {
  const response = await fetch(rest + '/auth/v1/admin' + path, {
    method,
    signal: AbortSignal.timeout(12000),
    headers: { apikey: server, 'Content-Type': 'application/json' },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  assert.ok(response.ok, 'Administración de fixture HTTP ' + response.status);
  return response.json();
}

async function createAccount(t, allowlisted) {
  const email = 'fase12-' + randomUUID() + '@example.com';
  const password = randomPassword();
  sql(
    "insert into storefront_private.user_provisioning(email,valid_until) values ('" +
      email +
      "',now()+interval '5 minutes')",
  );
  let id;
  t.after(async () => {
    if (id) await adminAuth('/users/' + id, 'DELETE');
    sql(
      "delete from storefront_private.user_provisioning where email='" +
        email +
        "'",
    );
  });
  const created = await adminAuth('/users', 'POST', {
    email,
    password,
    email_confirm: true,
    app_metadata: { expresiones_provisioned: true },
  });
  assert.match(created.id, /^[a-f0-9-]{36}$/u);
  id = created.id;
  if (allowlisted)
    sql(
      "insert into public.admins(user_id,display_name) values ('" +
        id +
        "','Fixture Fase 12')",
    );
  return { id, email, password };
}

function totp(secret, time = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes = [];
  let buffer = 0;
  let bits = 0;
  for (const letter of secret.replace(/=+$/u, '')) {
    const value = alphabet.indexOf(letter);
    assert.ok(value >= 0, 'Formato de clave TOTP de prueba.');
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const digest = createHmac('sha1', Buffer.from(bytes))
    .update(counter)
    .digest();
  return String(
    (digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, '0');
}

let vite;
let dispatch;
if (local) {
  const { createServer } = await import('vite');
  vite = await createServer({
    root: app,
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  });
  const { onRequestGet, onRequestPost } = await vite.ssrLoadModule(
    '/functions/api/admin/session.ts',
  );
  const env = {
    CATALOG_SUPABASE_URL: rest,
    CATALOG_PUBLISHABLE_KEY: publishable,
    CONSENT_HASH_SECRET: randomBytes(32).toString('hex'),
  };
  const routesByPath = {
    '/api/admin/session': { onRequestGet, onRequestPost },
  };
  if (catalog || publication || performanceSmoke)
    routesByPath['/api/admin/catalog'] = await vite.ssrLoadModule(
      '/functions/api/admin/catalog.ts',
    );
  if (settings || publication)
    routesByPath['/api/admin/settings'] = await vite.ssrLoadModule(
      '/functions/api/admin/settings.ts',
    );
  if (images || publication)
    routesByPath['/api/admin/images'] = await vite.ssrLoadModule(
      '/functions/api/admin/images.ts',
    );
  dispatch = (req) => {
    const routes = routesByPath[new URL(req.url).pathname];
    return (req.method === 'POST' ? routes.onRequestPost : routes.onRequestGet)(
      {
        request: req,
        env,
        waitUntil() {},
      },
    );
  };
} else {
  const id = process.env.CF_ACCESS_CLIENT_ID;
  const secret = process.env.CF_ACCESS_CLIENT_SECRET;
  assert.ok(
    id && secret,
    'Configura un token de servicio de Access autorizado en staging para este ensayo.',
  );
  dispatch = (req) => {
    req.headers.set('CF-Access-Client-Id', id);
    req.headers.set('CF-Access-Client-Secret', secret);
    return fetch(req);
  };
}

function browser() {
  const cookies = new Map();
  function request(path, body, contentType) {
    return dispatch(
      new Request(site + path, {
        method: body ? 'POST' : 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
        headers: {
          Origin: site,
          'Content-Type': contentType,
          Cookie: Array.from(cookies, ([k, v]) => k + '=' + v).join('; '),
        },
        ...(body ? { body } : {}),
      }),
    );
  }
  const session = async (command, status = 200, expected) => {
    const res = await request(
      '/api/admin/session',
      command ? JSON.stringify(command) : undefined,
      'application/json',
    );
    assert.equal(res.status, status, (command?.action ?? 'GET') + ' HTTP');
    assert.equal(res.headers.get('Cache-Control'), 'no-store, private');
    for (const cookie of res.headers.getSetCookie()) {
      assert.ok(
        cookie.includes('HttpOnly; SameSite=Strict; Secure'),
        'Flags de la cookie administrativa.',
      );
      const first = cookie.split(';')[0];
      const at = first.indexOf('=');
      const name = first.slice(0, at);
      const value = first.slice(at + 1);
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    const data = await res.json();
    assert.ok(
      !('access_token' in data || 'refresh_token' in data),
      'El JSON de sesión mantiene los tokens privados.',
    );
    if (expected) assert.equal(data.step, expected);
    return data;
  };
  session.catalog = (query = '', form) =>
    request(
      '/api/admin/catalog' + query,
      form,
      'application/x-www-form-urlencoded',
    );
  session.settings = (section, form) =>
    request(
      '/api/admin/settings?section=' + section,
      form,
      'application/x-www-form-urlencoded',
    );
  session.images = (query, body, type = 'application/octet-stream') =>
    request('/api/admin/images' + query, body, type);
  session.storage = (path, method = 'DELETE', body) =>
    fetch(rest + path, {
      method,
      headers: {
        apikey: publishable,
        Authorization: 'Bearer ' + cookies.get('__Secure-exp-admin'),
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(8000),
    });
  return session;
}

const login = ({ email, password }) => ({ action: 'login', email, password });
async function enroll(send, checkExpired = false) {
  const { factor, image, secret } = await send(
    { action: 'enroll' },
    200,
    'verify',
  );
  assert.ok(
    /^data:image\/svg\+xml;base64,/u.test(image) && secret.length > 10,
    'Se entrega el QR de la inscripción en curso.',
  );
  if (checkExpired) {
    const time = Date.now();
    const accepted = new Set(
      [-1, 0, 1].map((offset) => totp(secret, time + offset * 30000)),
    );
    const expired = Array.from({ length: 10 }, (_, index) =>
      totp(secret, time - (index + 4) * 30000),
    ).find((value) => !accepted.has(value));
    assert.ok(expired);
    await send({ action: 'verify', factor, code: expired }, 422);
  }
  const timeLeft = 30000 - (Date.now() % 30000);
  if (timeLeft < 8000) await delay(timeLeft + 100);
  await send({ action: 'verify', factor, code: totp(secret) }, 200, 'ready');
  return factor;
}

if (performanceSmoke) {
  test(
    'Staging real: diez guardados AAL2 y conflicto concurrente de revisiones',
    { timeout: 180_000 },
    async (t) => {
      t.after(() => vite?.close());
      const accounts = [
        await createAccount(t, true),
        await createAccount(t, true),
      ];
      const admins = accounts.map(() => browser());
      await Promise.all(
        admins.map(async (admin, index) => {
          await admin(login(accounts[index]), 200, 'enroll');
          await enroll(admin);
        }),
      );
      const slug = 'fase18-' + randomBytes(8).toString('hex');
      const name = 'Fixture rendimiento ' + slug;
      const snapshot = async () => {
        const response = await fetch(
          rest + '/rest/v1/rpc/get_public_storefront_snapshot_v1',
          {
            headers: { apikey: publishable },
            signal: AbortSignal.timeout(8000),
          },
        );
        assert.equal(response.status, 200);
        const { contentVersion, ...data } = await response.json();
        return { version: contentVersion, data };
      };
      const before = await snapshot();
      const save = (admin, version, description, reference = slug) =>
        admin.catalog(
          '',
          new URLSearchParams({
            action: 'save',
            version: String(version),
            reference,
            'f.id': slug,
            'f.name': name,
            'f.category': 'materials',
            'f.sku': slug.toUpperCase(),
            'f.unitLabel': 'rollo',
            'f.basePrice': '12.75',
            'f.description': description,
            'f.stock': '13',
            'f.stockStatus': 'in_stock',
            'f.isActive': '',
            'f.leadDays': '0',
            'f.productionPoints': '0',
            'f.attributes': '{}',
            't.count': '0',
            'v.count': '0',
          }),
        );
      try {
        assert.equal(
          (await save(admins[0], before.version, 'Inicial', '')).status,
          303,
        );
        const timings = [];
        let conflictTime;
        for (let number = 1; number <= 10; number++) {
          const selected = number === 5 ? admins : [admins[number % 2]];
          const attempts = await Promise.all(
            selected.map(async (actor, index) => {
              const start = performance.now();
              const response = await save(
                actor,
                before.version + number,
                'Revisión ' + number + ' · ' + index,
              );
              if (response.status === 409)
                assert.match(await response.text(), /Otra sesión cambió/u);
              return {
                time: Math.round(performance.now() - start),
                status: response.status,
              };
            }),
          );
          assert.deepEqual(
            attempts.map(({ status }) => status).sort(),
            number === 5 ? [303, 409] : [303],
          );
          for (const { status, time } of attempts) {
            if (status === 303) timings.push(time);
            else conflictTime = time;
          }
        }
        const [result] = read(`select version,
        (select count(*) from public.admin_audit_logs where resource_label='${name}') as audits,
        (select count(distinct actor_id) from public.admin_audit_logs where resource_label='${name}') as actors,
        (select description from public.families where slug='${slug}') as description
        from public.catalog_metadata where id='public'`);
        assert.deepEqual(result, {
          version: before.version + 11,
          audits: 11,
          actors: 2,
          description: 'Revisión 10 · 0',
        });
        const published = await snapshot();
        assert.equal(published.version, result.version);
        assert.deepEqual(published.data, before.data);
        console.log(
          JSON.stringify({
            saves: timings.length,
            p95Ms: Math.max(...timings),
            conflictMs: conflictTime,
          }),
        );
      } finally {
        sql(`delete from public.admin_audit_logs where resource_label='${name}';
        delete from public.families where slug='${slug}'`);
        const [restored] = read(`select
        (select count(*) from public.families where slug='${slug}') as fixtures,
        (select count(*) from public.admin_audit_logs where resource_label='${name}') as audits`);
        assert.deepEqual(restored, { fixtures: 0, audits: 0 });
        assert.deepEqual((await snapshot()).data, before.data);
      }
    },
  );
} else if (publication) {
  test(
    'Staging real: recorrido completo desde administración a la tienda y al SEO',
    { timeout: 840_000 },
    async (t) => {
      t.after(async () => {
        await vite?.close();
      });
      const account = await createAccount(t, true);
      const admin = browser();
      await admin(login(account), 200, 'enroll');
      await enroll(admin);
      await verifyPublication({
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
      });
    },
  );
} else if (settings) {
  test('Staging real: valida, publica, audita y restaura portada, cotización y calendario', async (t) => {
    t.after(async () => {
      await vite?.close();
    });
    const a = await createAccount(t, true);
    const b = await createAccount(t, true);
    const first = browser(),
      second = browser();
    assert.equal((await first.settings('settings')).status, 401);
    await first(login(a), 200, 'enroll');
    await second(login(b), 200, 'enroll');
    assert.equal((await first.settings('audit')).status, 403);
    await enroll(first);
    await enroll(second);
    const read = (query) =>
      JSON.parse(
        cli([
          'db',
          'query',
          '--remote=' + project,
          '--read-only',
          '--output',
          'json',
          query,
        ]),
      ).rows[0];
    const {
      settings: oldSettings,
      capacity: oldCapacity,
      version,
    } = read(`select
      (select data from public.site_settings where id='public') as settings,
      (select data from public.availability where id='public') as capacity,
      (select version from public.catalog_metadata where id='public') as version`);
    const accountID = [a.id, b.id].map((id) => "'" + id + "'::uuid").join(',');
    const sqlJson = (value) =>
      "convert_from(decode('" +
      Buffer.from(JSON.stringify(value)).toString('hex') +
      "','hex'),'UTF8')::jsonb";
    const baseForm = (revision, fields) =>
      new URLSearchParams({
        version: String(revision),
        action: 'save',
        ...fields,
      });
    const title = 'Portada QA ' + randomBytes(6).toString('hex');
    const form = (name) =>
      baseForm(version, {
        whatsapp: '51900000001',
        'home.title': name,
        'home.heroImage': 'products/fase6-qa/2026120301-detalle.webp',
        name: 'Local QA',
        address: 'Dirección de ensayo',
        latitude: '-12',
        longitude: '-75',
      });
    try {
      const state = await first.settings('settings');
      assert.equal(state.status, 200);
      assert.match(
        await state.text(),
        new RegExp('name="version" value="' + version + '"', 'u'),
      );
      const conflict = await Promise.all([
        first.settings('settings', form(title)),
        second.settings('settings', form(title)),
      ]);
      assert.deepEqual(
        conflict.map(({ status }) => status).sort((x, y) => x - y),
        [303, 409],
      );
      const duplicate = baseForm(version + 1, {
        count: '2',
        id0: 'detalle',
        id1: 'Detalle',
        label0: 'Detalle',
        label1: 'Duplicado',
        enabled0: 'yes',
        enabled1: 'yes',
        scope0: 'pickup',
        scope1: 'shalom',
        inputType0: 'any',
        inputType1: 'any',
      });
      const rejected = await first.settings('checkout', duplicate);
      assert.equal(rejected.status, 422);
      assert.match(await rejected.text(), /Revisa los textos públicos/u);
      const checkout = baseForm(version + 1, {
        count: '1',
        id0: 'detalle',
        label0: 'Información de prueba',
        scope0: 'pickup',
        inputType0: 'any',
        required0: 'yes',
        enabled0: 'yes',
      });
      assert.equal((await first.settings('checkout', checkout)).status, 303);
      const closed = read(
        "select ((now() at time zone 'America/Lima')::date+7)::text as date",
      ).date;
      const calendar = (slots) =>
        baseForm(version + 2, {
          horizon: '45',
          lead: '4',
          slots,
          count: '1',
          date0: closed,
          closed0: 'yes',
          reason0: 'Motivo QA privado',
          ...Object.fromEntries(
            Array.from({ length: 7 }, (_, i) => ['points' + i, '24']),
          ),
        });
      const invalid = await second.settings(
        'capacity',
        calendar('23:00 - 01:00'),
      );
      assert.equal(invalid.status, 422);
      const capacity = calendar('07:00 - 08:00');
      for (const key of ['pickup', 'shalom'])
        for (const day of ['1', '2', '3', '4', '5', '6'])
          capacity.append(key, day);
      assert.equal((await second.settings('capacity', capacity)).status, 303);
      const auditResponse = await first.settings('audit');
      assert.equal(auditResponse.status, 200);
      const audit = await auditResponse.text();
      assert.ok(audit.includes(a.email) && audit.includes(b.email));
      const snapshot = await fetch(
        rest + '/rest/v1/rpc/get_public_storefront_snapshot_v1',
        { headers: { apikey: publishable } },
      ).then((response) => response.json());
      assert.equal(snapshot.contentVersion, version + 3);
      assert.equal(
        snapshot.settings.checkoutFields[0].label,
        'Información de prueba',
      );
      assert.equal(snapshot.capacity.minimumLeadDays, 4);
      assert.ok(snapshot.capacity.closedDates.includes(closed));
      assert.doesNotMatch(
        JSON.stringify(snapshot),
        /Motivo QA privado|reservedPointsByDate|example\.com/u,
      );
      if (!local) {
        const started = Date.now();
        let page;
        while (Date.now() - started < 60_000) {
          const [home, catalog] = await Promise.all([
            fetch(site + '/', { signal: AbortSignal.timeout(6000) }),
            fetch(site + '/api/catalog', { signal: AbortSignal.timeout(6000) }),
          ]);
          page = await home.text();
          const data = await catalog.json();
          if (page.includes(title) && data.version === version + 3) break;
          await delay(2000);
        }
        assert.ok(
          page?.includes(title),
          'La portada debe reflejar el cambio en 60 segundos.',
        );
        assert.match(
          page,
          /src="\/media\/catalog\/products\/fase6-qa\/2026120301-detalle\.webp"/u,
        );
        const help = await fetch(site + '/ayuda/').then((response) =>
          response.text(),
        );
        assert.match(help, /href="https:\/\/wa\.me\/51900000001"/u);
        console.log(
          'Propagación del HTML público y el catálogo: ' +
            (Date.now() - started) +
            ' ms.',
        );
      }
    } finally {
      sql(`update public.site_settings set data=${sqlJson(oldSettings)} where id='public';
        update public.availability set data=${sqlJson(oldCapacity)} where id='public';
        delete from public.admin_audit_logs where actor_id in (${accountID})`);
      const current = read(
        "select (select data from public.site_settings where id='public') as settings,(select data from public.availability where id='public') as capacity",
      );
      assert.deepEqual(current.settings, oldSettings);
      assert.deepEqual(current.capacity, oldCapacity);
    }
  });
} else if (images) {
  test('Staging real: acceso, reemplazos simultáneos, recuperación y limpieza de imágenes', async (t) => {
    t.after(async () => {
      await vite?.close();
    });
    const primary = await createAccount(t, true);
    const secondary = await createAccount(t, true);
    const first = browser();
    const second = browser();
    const slug = 'fase14-' + randomBytes(8).toString('hex');
    const name = 'Fixture imágenes ' + slug;
    const owners = "'" + primary.id + "','" + secondary.id + "'";
    const params = '?family=' + slug;
    const bytes = readFileSync(
      new URL('../fixtures/imaging/derivado.webp', import.meta.url),
    );
    const length = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    const payload = Buffer.concat([length, bytes, bytes]);
    const read = (query) =>
      JSON.parse(
        cli([
          'db',
          'query',
          '--remote=' + project,
          '--read-only',
          '--output',
          'json',
          query,
        ]),
      ).rows;
    const paths = () =>
      read(
        "select name from storage.objects where bucket_id='catalog' and name like 'admin-images/v1/%' and owner_id in (" +
          owners +
          ')',
      ).map(({ name }) => name);
    sql(`insert into public.families(slug,name,category_id,cover_path,cover_detail_path,cover_thumb_path)
      select '${slug}','${name}',category_id,cover_path,cover_detail_path,cover_thumb_path
      from public.families where slug='fase6-muestra-catalogo';
      insert into public.variants(family_id,slug,name)
      select id,'marfil','Marfil' from public.families where slug='${slug}'`);
    try {
      assert.equal((await first.images(params)).status, 401);
      await first(login(primary), 200, 'enroll');
      await second(login(secondary), 200, 'enroll');
      assert.equal((await first.images(params)).status, 403);
      await enroll(first);
      await enroll(second);
      const state = await first.images(params);
      assert.equal(state.status, 200);
      const html = await state.text();
      const previous = html.match(/(\/media\/catalog\/[^"]+)"/u)?.[1];
      assert.ok(previous, 'La familia de prueba hereda una imagen válida.');
      const version = Number(html.match(/version=(\d+)"/u)?.[1]);
      assert.ok(Number.isSafeInteger(version));
      const write = params + '&version=' + version;
      const simultaneous = await Promise.all([
        first.images(write, payload),
        second.images(write, payload),
      ]);
      const statuses = simultaneous
        .map(({ status }) => status)
        .sort((a, b) => a - b);
      assert.deepEqual(statuses, [200, 409]);
      const success = simultaneous.find(({ status }) => status === 200);
      const stored = await success.json();
      assert.match(
        stored.detail,
        /^admin-images\/v1\/\d{13}-[a-f0-9-]{36}\/detail\.webp$/u,
      );
      assert.deepEqual(
        paths().sort(),
        [stored.detail, stored.thumbnail].sort(),
      );
      const live = await (await first.images(params)).text();
      assert.ok(live.includes(stored.detail));
      assert.ok(live.includes('version=' + (version + 1) + '"'));
      const mediaBase = local
        ? rest + '/storage/v1/object/public/catalog/'
        : site + '/media/catalog/';
      for (const key of [stored.detail, stored.thumbnail]) {
        const photo = await fetch(mediaBase + key, {
          signal: AbortSignal.timeout(5000),
        });
        assert.equal(photo.status, 200);
        assert.equal(photo.headers.get('content-type'), 'image/webp');
        if (!local)
          assert.equal(
            photo.headers.get('cache-control'),
            'public, max-age=31536000, immutable',
          );
        assert.deepEqual(Buffer.from(await photo.arrayBuffer()), bytes);
      }
      const removedLive = await first.storage(
        '/storage/v1/object/catalog',
        'DELETE',
        { prefixes: [stored.detail] },
      );
      assert.ok(
        removedLive.status >= 400 || (await removedLive.json()).length === 0,
      );
      assert.deepEqual(
        paths().sort(),
        [stored.detail, stored.thumbnail].sort(),
      );
      const old = await fetch(
        local
          ? rest +
              '/storage/v1/object/public/catalog/' +
              previous.slice('/media/catalog/'.length)
          : site + previous,
      );
      assert.equal(old.status, 200);
      await old.body?.cancel();
      const variant = params + '&variant=marfil';
      const variantBefore = await first.images(variant);
      assert.equal(variantBefore.status, 200);
      assert.match(await variantBefore.text(), /Imagen de variante/u);
      const variantSaved = await second.images(
        variant + '&version=' + (version + 1),
        payload,
      );
      assert.equal(variantSaved.status, 200);
      const variantPaths = await variantSaved.json();
      assert.notEqual(variantPaths.detail, stored.detail);
      assert.match(
        await (await first.images(variant)).text(),
        new RegExp(variantPaths.detail, 'u'),
      );
      assert.deepEqual(
        paths().sort(),
        [
          stored.detail,
          stored.thumbnail,
          variantPaths.detail,
          variantPaths.thumbnail,
        ].sort(),
      );
      console.log(
        'Una sola pareja se guardó. El conflicto se compensó y la imagen anterior sigue disponible.',
      );
    } finally {
      sql(`delete from public.admin_audit_logs where resource_label='${name}';
        delete from public.families where slug='${slug}';`);
      const remove = paths();
      if (remove.length) {
        const deletion = await fetch(rest + '/storage/v1/object/catalog', {
          method: 'DELETE',
          headers: { apikey: server, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefixes: remove }),
          signal: AbortSignal.timeout(8000),
        });
        assert.equal(
          deletion.status,
          200,
          'Storage retiró exclusivamente los fixtures.',
        );
      }
      sql(
        'delete from storefront_private.catalog_image_batches where owner in (' +
          owners +
          ')',
      );
      assert.deepEqual(paths(), []);
    }
  });
} else if (catalog) {
  test('Staging real: crea, coteja campos, impide pisar revisiones y borra un fixture oculto', async (t) => {
    t.after(async () => {
      await vite?.close();
    });
    const current = await createAccount(t, true);
    const other = await createAccount(t, true);
    const first = browser();
    const second = browser();
    const slug = 'fase13-' + randomBytes(8).toString('hex');
    const name = 'Fixture catálogo ' + slug;
    t.after(() => {
      sql(
        "delete from public.admin_audit_logs where resource_label='" +
          name +
          "'; delete from public.families where slug='" +
          slug +
          "'",
      );
    });
    const readVersion = (html) => {
      const revision = html.match(/name="version" value="(\d+)"/u)?.[1];
      assert.ok(revision, 'Se mostró una revisión del editor.');
      return Number(revision);
    };
    const dashboard = await first.catalog();
    assert.equal(dashboard.status, 401);
    await first(login(current), 200, 'enroll');
    await second(login(other), 200, 'enroll');
    assert.equal((await first.catalog()).status, 403);
    await enroll(first);
    await enroll(second);
    const fresh = async (sender, query) => {
      const response = await sender.catalog(query);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store, private');
      return response.text();
    };
    const start = readVersion(
      await fresh(first, '?view=new&category=materials'),
    );
    const form = new URLSearchParams({
      action: 'save',
      version: String(start),
      'f.id': slug,
      'f.name': name,
      'f.category': 'materials',
      'f.sku': slug.toUpperCase(),
      'f.unitLabel': 'rollo',
      'f.basePrice': '12,75',
      'f.description': 'Descripción de prueba',
      'f.stock': '13',
      'f.stockStatus': 'in_stock',
      'f.isActive': 'true',
      'f.isFeatured': 'true',
      'f.leadDays': '3',
      'f.productionPoints': '6',
      'f.attributes': '{"acabado":"mate"}',
      'f.tags': 'papel',
      't.count': '1',
      't.0.minQuantity': '12',
      't.0.unitPrice': '11',
      'v.count': '1',
      'v.0.name': 'Marfil',
      'v.0.id': 'marfil',
      'v.0.sku': slug.toUpperCase() + '-V',
      'v.0.stockStatus': 'in_stock',
      'v.0.isActive': 'true',
      'v.0.attributes': '{"acabado":"liso"}',
      'v.0.t.count': '0',
    });
    const saved = await first.catalog('', form);
    assert.equal(saved.status, 303);
    assert.equal(
      saved.headers.get('location'),
      '/api/admin/catalog?edit=' + slug + '&notice=saved',
    );
    const reloaded = await fresh(first, '?edit=' + slug);
    for (const fragment of [
      'value="12.75"',
      'value="13"',
      'value="3"',
      'value="rollo"',
      'value="Marfil"',
      'Descripción de prueba',
      '&quot;acabado&quot;: &quot;mate&quot;',
      'value="11"',
    ])
      assert.ok(reloaded.includes(fragment), 'Campo recargado: ' + fragment);
    const next = readVersion(reloaded);
    assert.equal(next, start + 1);
    const stale = await second.catalog('', form);
    assert.equal(stale.status, 409);
    assert.match(await stale.text(), /Otra sesión cambió/u);
    const change = (version, action, confirmation = '') =>
      new URLSearchParams({
        action,
        version: String(version),
        id: slug,
        category: 'materials',
        confirmation,
      });
    assert.equal((await first.catalog('', change(next, 'hide'))).status, 303);
    const hidden = await fresh(first, '?edit=' + slug);
    assert.equal(readVersion(hidden), next + 1);
    assert.match(hidden, /Restaurar producto/u);
    assert.equal(
      (await first.catalog('', change(next + 1, 'delete', 'no-confirmado')))
        .status,
      422,
    );
    assert.equal(
      (await first.catalog('', change(next + 1, 'restore'))).status,
      303,
    );
    assert.equal(
      (await first.catalog('', change(next + 2, 'hide'))).status,
      303,
    );
    assert.equal(
      (await first.catalog('', change(next + 3, 'delete', slug))).status,
      303,
    );
    assert.equal((await first.catalog('?edit=' + slug)).status, 404);
  });
} else {
  test('Staging real: dos administradores, exclusión, recuperación y contraseña', async (t) => {
    try {
      const primary = await createAccount(t, true);
      const secondary = await createAccount(t, true);
      const visitor = await createAccount(t, false);
      const first = browser();
      const second = browser();
      await first(undefined, 200, 'login');
      await first(
        { ...login(primary), password: 'Contraseña incorrecta' },
        401,
      );
      await first(login(visitor), 403, 'login');
      await first(login(primary), 200, 'enroll');
      const factor = await enroll(first, true);
      await first(undefined, 200, 'ready');
      await second(login(secondary), 200, 'enroll');
      await enroll(second);
      await second(undefined, 200, 'ready');
      const recovery = await adminAuth(
        '/users/' + primary.id + '/factors/' + factor,
        'DELETE',
      );
      assert.ok(
        recovery !== undefined,
        'El procedimiento de recuperación eliminó el factor sintético.',
      );
      await first(undefined, 200, 'enroll');
      await first({ action: 'logout' }, 200, 'login');
      await first(login(primary), 200, 'enroll');
      await enroll(first);
      const newPassword = randomPassword();
      await first(
        {
          action: 'password',
          current: primary.password,
          password: 'solo-letras',
        },
        422,
      );
      await first(
        {
          action: 'password',
          current: primary.password,
          password: newPassword,
        },
        200,
        'login',
      );
      await first(login(primary), 401);
      await first(login({ ...primary, password: newPassword }), 200, 'verify');
      await first({ action: 'logout' }, 200, 'login');
      await second({ action: 'logout' }, 200, 'login');
      await first(undefined, 200, 'login');
    } finally {
      await vite?.close();
    }
  });
}
