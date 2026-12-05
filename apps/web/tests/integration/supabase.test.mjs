import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const {
  SUPABASE_TEST_URL: url,
  SUPABASE_TEST_PUBLISHABLE_KEY: publishable,
  SUPABASE_TEST_SERVER_KEY: server,
  FASE3_TEST_DB_SERVICE: dbService,
} = process.env;
const staging = 'https://clvxfpvkufuixfraqwil.supabase.co';
const local = ['http://127.0.0.1:54321', 'http://localhost:54321'].includes(
  url,
);
assert.ok(
  local || (url === staging && dbService === 'expresiones_staging'),
  'Solo Supabase de prueba.',
);
assert.ok(
  publishable && server,
  'Faltan las dos claves de la instancia de prueba.',
);

function sql(query) {
  const target = local
    ? ['-d', 'postgres', '-h', '127.0.0.1', '-p', '54322', '-U', 'postgres']
    : ['-d', 'service=expresiones_staging'];
  return execFileSync(
    'psql',
    ['-XqAt', '-v', 'ON_ERROR_STOP=1', ...target, '-c', query],
    {
      env: {
        ...process.env,
        PGCONNECT_TIMEOUT: '5',
        ...(local ? { PGPASSWORD: 'postgres' } : {}),
      },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  ).trim();
}

async function request(
  path,
  { body, method, token, adminApi = false, authenticated = false } = {},
) {
  const apikey = adminApi ? server : publishable;
  const auth = token ?? (apikey.startsWith('ey') ? apikey : undefined);
  const res = await fetch(`${url}${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      apikey,
      'Content-Type': 'application/json',
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      ...(authenticated && !auth
        ? { Authorization: 'Bearer invalid-test' }
        : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  const raw = await res.text();
  return { status: res.status, data: raw ? JSON.parse(raw) : null };
}

const rpc = (name, body = {}, options) =>
  request(`/rest/v1/rpc/${name}`, { body, ...options });
async function snapshot() {
  const res = await rpc('get_public_storefront_snapshot_v1');
  assert.equal(res.status, 200);
  return res.data;
}

function codeFor(base32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes = [];
  let value = 0;
  let bits = 0;
  for (const letter of base32.replace(/=+$/, '').toUpperCase()) {
    const digit = alphabet.indexOf(letter);
    assert.ok(digit >= 0, 'El secreto TOTP de prueba tiene formato Base32.');
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  return String(
    (mac.readUInt32BE(mac.at(-1) & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, '0');
}

async function fixtureUser(at, allowlisted) {
  const email = `expresiones-fase3-${randomUUID()}@example.com`;
  const password = randomBytes(24).toString('hex');
  sql(`insert into storefront_private.user_provisioning(email, valid_until)
    values ('${email}', now() + interval '5 minutes');`);
  at.after(() =>
    sql(
      `delete from storefront_private.user_provisioning where email='${email}';`,
    ),
  );
  const result = await request('/auth/v1/admin/users', {
    adminApi: true,
    body: {
      email,
      password,
      email_confirm: true,
      app_metadata: { expresiones_provisioned: true },
    },
  });
  assert.ok(
    [200, 201].includes(result.status),
    `GoTrue createUser: ${result.status}`,
  );
  const id = result.data.id;
  assert.match(id, /^[a-f0-9-]{36}$/);
  at.after(async () => {
    const deleted = await request(`/auth/v1/admin/users/${id}`, {
      adminApi: true,
      method: 'DELETE',
    });
    assert.equal(deleted.status, 200);
  });
  if (allowlisted)
    sql(
      `insert into public.admins (user_id, display_name) values ('${id}', 'Prueba sintética');`,
    );
  return { email, password };
}

async function login(credentials) {
  const res = await request('/auth/v1/token?grant_type=password', {
    body: credentials,
  });
  assert.equal(res.status, 200);
  return res.data.access_token;
}

function claims(token) {
  return JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
  );
}

async function elevate(token) {
  const enroll = await request('/auth/v1/factors', {
    token,
    body: { factor_type: 'totp' },
  });
  assert.ok(
    [200, 201].includes(enroll.status),
    `GoTrue TOTP enroll: ${enroll.status}`,
  );
  const { id, totp } = enroll.data;
  const nextWindowIn = 30000 - (Date.now() % 30000);
  if (nextWindowIn < 3000) await delay(nextWindowIn + 100);
  const challenge = await request(`/auth/v1/factors/${id}/challenge`, {
    token,
    body: {},
  });
  assert.equal(challenge.status, 200);
  const verified = await request(`/auth/v1/factors/${id}/verify`, {
    token,
    body: { challenge_id: challenge.data.id, code: codeFor(totp.secret) },
  });
  assert.equal(verified.status, 200);
  assert.equal(claims(verified.data.access_token).aal, 'aal2');
  return verified.data.access_token;
}

test('anon obtiene el snapshot y ninguna tabla o escritor público', async () => {
  const doc = await snapshot();
  assert.equal(doc.schemaVersion, 1);
  assert.ok(doc.contentVersion >= 1);
  assert.ok(Array.isArray(doc.capacity.closedDates));
  assert.equal(doc.capacity.reservedPointsByDate, undefined);
  for (const table of [
    'families',
    'admins',
    'site_settings',
    'availability',
    'legal_consents',
  ]) {
    assert.ok((await request(`/rest/v1/${table}?select=*`)).status >= 400);
  }
  for (const name of ['record_product_popularity', 'record_legal_consent_v1']) {
    assert.ok((await rpc(name)).status >= 400);
  }
  const signup = await request('/auth/v1/signup', {
    body: {
      email: 'fase3-signup-disabled@example.com',
      password: randomBytes(24).toString('hex'),
    },
  });
  assert.ok(signup.status >= 400 && signup.status < 500);
});

test('sesiones reales AAL1, no-admin y dos admins TOTP, aislamiento y concurrencia', async (t) => {
  const user = await fixtureUser(t, false);
  const admin = await fixtureUser(t, true);
  const other = await fixtureUser(t, true);
  const [regular, aal1, secondAal1] = await Promise.all([
    login(user),
    login(admin),
    login(other),
  ]);
  assert.equal(claims(aal1).aal, 'aal1');
  assert.equal(
    (await rpc('is_current_admin', {}, { token: regular })).data,
    false,
  );
  assert.equal((await rpc('is_current_admin', {}, { token: aal1 })).data, true);
  const initial = (await snapshot()).contentVersion;
  const slug = `fase3-${randomBytes(7).toString('hex')}`;
  const name = 'Cinta de prueba Fase 3';
  t.after(() => {
    sql(`delete from public.admin_audit_logs where resource_label in ('${name}', 'Prueba concurrente');
      delete from public.families where slug = '${slug}';`);
  });
  const payload = {
    id: slug,
    name,
    basePrice: 7,
    attributes: { contenido: 'Prueba', adminEmail: 'privado@example.invalid' },
    priceTiers: [{ minQuantity: 3, unitPrice: 6 }],
  };
  const body = { expected_version: initial, payload };
  for (const token of [regular, aal1]) {
    assert.equal(
      (await rpc('admin_save_catalog_family_v1', body, { token })).status,
      403,
    );
    assert.deepEqual(
      (await request('/rest/v1/site_settings?select=*', { token })).data,
      [],
    );
  }
  const invalid = `${aal1.slice(0, -10)}aaaaaaaaaa`;
  assert.equal(
    (await rpc('admin_save_catalog_family_v1', body, { token: invalid }))
      .status,
    401,
  );
  const aal2 = await elevate(aal1);
  const second = await elevate(secondAal1);
  const regularAal2 = await elevate(regular);
  assert.equal(
    (await rpc('admin_save_catalog_family_v1', body, { token: regularAal2 }))
      .status,
    403,
  );
  const path = `/storage/v1/object/catalog/fase3-ci/${slug}.webp`;
  const image = await readFile(
    new URL(
      '../../../../assets/images/module_covers/alambre-floral.webp',
      import.meta.url,
    ),
  );
  const storage = (token, mime = 'image/webp', method = 'POST') =>
    fetch(`${url}${path}`, {
      method,
      headers: {
        apikey: publishable,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'Content-Type': mime,
      },
      body: method === 'POST' ? image : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  for (const token of [null, aal1, regularAal2])
    assert.ok((await storage(token)).status >= 400);
  assert.ok((await storage(aal2, 'text/plain')).status >= 400);
  const uploaded = await storage(aal2);
  assert.ok(uploaded.ok, `Storage WebP AAL2: ${uploaded.status}`);
  try {
    const retrieved = await fetch(
      `${url}${path.replace('/object/', '/object/public/')}`,
    );
    assert.equal(retrieved.status, 200);
    assert.deepEqual(Buffer.from(await retrieved.arrayBuffer()), image);
  } finally {
    const removed = await request('/storage/v1/object/catalog', {
      token: aal2,
      method: 'DELETE',
      body: { prefixes: [`fase3-ci/${slug}.webp`] },
    });
    assert.equal(removed.status, 200);
  }
  assert.equal(
    (await request('/rest/v1/site_settings?select=*', { token: aal2 })).data
      .length,
    1,
  );
  const writes = await Promise.all([
    rpc('admin_save_catalog_family_v1', body, { token: aal2 }),
    rpc(
      'admin_save_catalog_family_v1',
      { ...body, payload: { ...payload, name: 'Prueba concurrente' } },
      { token: second },
    ),
  ]);
  assert.equal(writes.filter(({ status }) => status === 200).length, 1);
  assert.equal(writes.filter(({ data }) => data?.code === '40001').length, 1);
  const after = await snapshot();
  assert.equal(after.contentVersion, initial + 1);
  const published = after.families.filter((family) => family.slug === slug);
  assert.equal(published.length, 1);
  assert.deepEqual(published[0].attributes, { contenido: 'Prueba' });
});

test('dos administradores no pisan el orden, el ganador rebalancea y conserva la auditoría', async (t) => {
  const left = await fixtureUser(t, true);
  const right = await fixtureUser(t, true);
  const [leftToken, rightToken] = await Promise.all([
    login(left).then(elevate),
    login(right).then(elevate),
  ]);
  const category = 'qa-order-' + randomBytes(5).toString('hex');
  const slugs = ['a', 'b', 'c'].map((letter) => category + '-' + letter);
  sql(`insert into public.categories(slug,name,kind) values ('${category}','${category}','material');
    insert into public.families(slug,name,category_id,sort_order)
    select item.slug,item.slug,c.id, item.position * 10 from public.categories c,
    unnest(array[${slugs.map((slug) => "'" + slug + "'").join(',')}]) with ordinality item(slug,position)
    where c.slug='${category}';`);
  t.after(() =>
    sql(`delete from public.admin_audit_logs where resource_label like '${category}-%';
    delete from public.families where category_id=(select id from public.categories where slug='${category}');
    delete from public.categories where slug='${category}';`),
  );
  const initial = (
    await rpc(
      'admin_get_catalog_v1',
      { family_slug: null },
      { token: leftToken },
    )
  ).data.version;
  const candidateOrders = [
    [slugs[2], slugs[0], slugs[1]],
    [...slugs].reverse(),
  ];
  const results = await Promise.all(
    [leftToken, rightToken].map((token, index) =>
      rpc(
        'admin_set_family_order_v1',
        {
          expected_version: initial,
          category_slug: category,
          family_slugs: candidateOrders[index],
        },
        { token },
      ),
    ),
  );
  const winner = results.findIndex(({ status }) => status === 200);
  assert.ok(winner >= 0);
  assert.equal(results[1 - winner].data.code, '40001');
  assert.equal(results[winner].data, initial + 1);
  const document = (
    await rpc(
      'admin_get_catalog_v1',
      { family_slug: null },
      { token: leftToken },
    )
  ).data;
  assert.deepEqual(
    document.items
      .filter((item) => item.category === category)
      .map((item) => item.id),
    candidateOrders[winner],
  );
  assert.equal(
    sql(
      `select count(*) from public.families where category_id=(select id from public.categories where slug='${category}') and sort_order between 0 and 2`,
    ),
    '3',
  );
  const actor = claims([leftToken, rightToken][winner]).sub;
  assert.equal(
    sql(`select count(*) from public.admin_audit_logs where resource_label like '${category}-%'
    and actor_id='${actor}' and action='update'`),
    '3',
  );
});

test('consentimiento mínimo protegido, idempotente y con límite transaccional', async (t) => {
  const hash = randomBytes(32).toString('hex');
  const ids = Array.from({ length: 10 }, () => randomUUID());
  t.after(() => {
    sql(`delete from public.legal_consents where id in (${ids.map((id) => `'${id}'`).join(',')});
      delete from storefront_private.consent_rate where subject = '${hash}';`);
  });
  const send = (id, context = 'cookie_notice') =>
    rpc(
      'record_legal_consent_v1',
      {
        request_id: id,
        consent_context: context,
        client_hash: hash,
      },
      { adminApi: true },
    );
  const first = await send(ids[0]);
  assert.equal(first.status, 200);
  assert.equal(first.data, ids[0]);
  assert.equal((await send(ids[0])).data, ids[0]);
  assert.equal((await send(ids[0], 'checkout_coordination')).status, 400);
  for (const id of ids.slice(1, 8)) assert.equal((await send(id)).status, 200);
  assert.equal((await send(ids[8])).status, 429);
  assert.equal(
    sql(
      `select count(*) from public.legal_consents where id in (${ids.map((id) => `'${id}'`).join(',')})`,
    ),
    '8',
  );
});
