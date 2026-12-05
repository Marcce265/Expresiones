import { afterEach, expect, test, vi } from 'vitest';
import {
  authorizeAdmin,
  onRequestGet,
  onRequestPost,
} from '../../functions/api/admin/session';
import type { CatalogContext } from '../../functions/catalog-runtime';

const site = 'https://expresiones-astro-staging.pages.dev';
const origin = 'https://clvxfpvkufuixfraqwil.supabase.co';
const email = 'qa@example.com';
const factor = '22fd9a4b-d367-47ad-9f2f-fa77b21da707';
const challenge = '481aeb23-cecc-4d99-8880-5c04d803495e';
const credentials = { action: 'login', email, password: 'SyntheticPassword7!' };
const strong = 'NewSyntheticPassword7!';
const base32 = 'JBSWY3DPEHPK3PXP';

const token = (aal: string, exp = Math.floor(Date.now() / 1000) + 3600) =>
  'fixture.' +
  Buffer.from(JSON.stringify({ aal, exp })).toString('base64url') +
  '.fixture';
const aal1 = token('aal1');
const aal2 = token('aal2');
const expired = token('aal1', 1712345);
const session = (access_token = aal1) => ({
  access_token,
  refresh_token: 'test-refresh',
});
const user = (status?: string) => ({
  email,
  factors: status ? [{ id: factor, status, factor_type: 'totp' }] : [],
});

function call(
  options: {
    body?: unknown;
    token?: string;
    refresh?: string;
    host?: string;
    env?: CatalogContext['env'];
    headers?: Record<string, string>;
  } = {},
) {
  const {
    body,
    token,
    refresh,
    host = site,
    headers = {},
    env = {
      CATALOG_SUPABASE_URL: origin,
      CATALOG_PUBLISHABLE_KEY: 'sb_publishable_test',
      CONSENT_HASH_SECRET: 'synthetic hashing input for fixtures',
    },
  } = options;
  const method = body === undefined ? 'GET' : 'POST';
  const prefix = host.startsWith('http:') ? '' : '__Secure-';
  const request = new Request(host + '/api/admin/session', {
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: host,
      Cookie: [
        token && prefix + 'exp-admin=' + token,
        refresh && prefix + 'exp-refresh=' + refresh,
      ]
        .filter(Boolean)
        .join('; '),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return (method === 'GET' ? onRequestGet : onRequestPost)({
    request,
    env,
    waitUntil() {},
  });
}

type Route = [method: string, path: string, value?: unknown, status?: number];
function upstream(...routes: Route[]) {
  const fetch = vi.fn(async (input: string, init: RequestInit) => {
    const next = routes.shift();
    if (!next) return new Response(null, { status: 500 });
    const [method, path, value, status = 200] = next;
    expect(input).toBe(origin + path);
    expect(init.method).toBe(method);
    return value === undefined
      ? new Response(null, { status })
      : Response.json(value, { status });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const signIn = (value: unknown = session(), status = 200): Route => [
  'POST',
  '/auth/v1/token?grant_type=password',
  value,
  status,
];
const getUser = (status?: string): Route => [
  'GET',
  '/auth/v1/user',
  user(status),
];
const member = (allowed = true): Route => [
  'POST',
  '/rest/v1/rpc/is_current_admin',
  allowed,
];
const unused = (allowed = true): Route => [
  'POST',
  '/rest/v1/rpc/admin_totp_unused_v1',
  allowed,
];
const proof = (allowed = true): Route => [
  'POST',
  '/rest/v1/rpc/can_admin_write',
  allowed,
];
const logout = (scope = 'local'): Route => [
  'POST',
  '/auth/v1/logout?scope=' + scope,
  undefined,
  204,
];

afterEach(() => vi.unstubAllGlobals());

test('rechaza orígenes, previews, bases desconocidas y cuerpos inválidos sin contactar Supabase', async () => {
  const simulated = upstream();
  expect(
    (await call({ headers: { 'sec-fetch-site': 'cross-site' } })).status,
  ).toBe(403);
  expect(
    (
      await call({
        body: credentials,
        headers: { Origin: 'https://externo.invalid' },
      })
    ).status,
  ).toBe(403);
  expect(
    (
      await call({
        host: 'https://preview.expresiones-astro-staging.pages.dev',
      })
    ).status,
  ).toBe(403);
  expect(
    (await call({ env: { CATALOG_SUPABASE_URL: 'http://localhost:54321' } }))
      .status,
  ).toBe(403);
  expect((await call({ env: {} })).status).toBe(503);
  expect(
    (
      await call({
        env: {
          CATALOG_SUPABASE_URL: origin,
          CATALOG_PUBLISHABLE_KEY: 'synthetic',
        },
      })
    ).status,
  ).toBe(503);
  expect(
    (await call({ body: { ...credentials, password: 'x'.repeat(4100) } }))
      .status,
  ).toBe(400);
  expect(
    (
      await call({
        body: { ...credentials, redirect: 'https://externo.invalid' },
      })
    ).status,
  ).toBe(400);
  expect(
    (await call({ body: { action: 'verify', factor, code: 'a'.repeat(6) } }))
      .status,
  ).toBe(400);
  expect(
    (await call({ body: [], headers: { 'Content-Type': 'text/plain' } }))
      .status,
  ).toBe(400);
  expect(simulated).not.toHaveBeenCalled();
});

test('sesión anónima no cacheable, sin tokens incluso con cookies duplicadas', async () => {
  const simulated = upstream();
  const response = await call({
    headers: {
      Cookie:
        '__Secure-exp-admin=foo; __Secure-exp-admin=bar; __Secure-exp-refresh=outside!',
    },
  });
  expect(response.headers.get('cache-control')).toBe('no-store, private');
  expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  expect(await response.json()).toEqual({ step: 'login' });
  expect(simulated).not.toHaveBeenCalled();
});

test('credenciales incorrectas, límites y fallos del proveedor tienen respuestas acotadas', async () => {
  upstream(
    signIn({ secret: 'never returned' }, 400),
    signIn({}, 429),
    signIn({}, 500),
  );
  for (const status of [401, 429, 503]) {
    const res = await call({ body: credentials });
    expect(res.status).toBe(status);
    expect(await res.text()).not.toContain('secret');
    expect(res.headers.get('cache-control')).toBe('no-store, private');
  }
});

test('no administrador cierra sesión y AAL1 nunca pasa directamente al dashboard', async () => {
  const fetch = upstream(
    signIn(),
    getUser('verified'),
    member(false),
    logout(),
    signIn(),
    getUser('verified'),
    member(),
    getUser('verified'),
    member(),
  );
  const rejected = await call({ body: credentials });
  expect(rejected.status).toBe(403);
  expect(
    rejected.headers
      .getSetCookie()
      .every((cookie) => cookie.endsWith('Max-Age=0')),
  ).toBe(true);
  const accepted = await call({ body: credentials });
  expect(await accepted.json()).toEqual({ step: 'verify', factor });
  expect(accepted.headers.getSetCookie()).toHaveLength(2);
  expect(
    accepted.headers
      .getSetCookie()
      .every((cookie) =>
        cookie.includes('Path=/api/admin/; HttpOnly; SameSite=Strict; Secure'),
      ),
  ).toBe(true);
  expect((await call({ body: credentials, token: aal1 })).status).toBe(409);
  expect(
    (
      await call({
        body: {
          action: 'password',
          current: credentials.password,
          password: strong,
        },
        token: aal1,
      })
    ).status,
  ).toBe(403);
  expect(fetch).toHaveBeenCalledTimes(9);
});

test('inscribe TOTP, genera QR en el servidor y exige prueba AAL2', async () => {
  upstream(
    signIn(),
    getUser(),
    member(),
    getUser('unverified'),
    member(),
    ['DELETE', '/auth/v1/factors/' + factor],
    [
      'POST',
      '/auth/v1/factors',
      {
        id: factor,
        totp: {
          secret: base32,
          uri: 'otpauth://totp/Expresiones?secret=' + base32,
        },
      },
    ],
    getUser('unverified'),
    member(),
    unused(),
    ['POST', '/auth/v1/factors/' + factor + '/challenge', { id: challenge }],
    ['POST', '/auth/v1/factors/' + factor + '/verify', session(aal2)],
    proof(),
    unused(),
  );
  expect(await (await call({ body: credentials })).json()).toEqual({
    step: 'enroll',
  });
  const qr = await (
    await call({ token: aal1, body: { action: 'enroll' } })
  ).json();
  expect(qr.secret).toBe(base32);
  expect(qr.image).toMatch(/^data:image\/svg\+xml;base64,/u);
  expect(Buffer.from(qr.image.split(',')[1], 'base64').toString()).toMatch(
    /^<svg/u,
  );
  const ready = await call({
    token: aal1,
    body: { action: 'verify', factor, code: '123456' },
  });
  expect(await ready.json()).toEqual({ step: 'ready' });
  expect(ready.headers.getSetCookie()[0]).toContain(aal2);
});

test('código incorrecto, vencido o reutilizado y prueba AAL2 denegada', async () => {
  upstream(
    getUser('verified'),
    member(),
    unused(),
    ['POST', '/auth/v1/factors/' + factor + '/challenge', null, 429],
    getUser('verified'),
    member(),
    unused(),
    ['POST', '/auth/v1/factors/' + factor + '/challenge', { id: challenge }],
    ['POST', '/auth/v1/factors/' + factor + '/verify', null, 422],
    getUser('verified'),
    member(),
    unused(),
    ['POST', '/auth/v1/factors/' + factor + '/challenge', { id: challenge }],
    ['POST', '/auth/v1/factors/' + factor + '/verify', session(aal2)],
    proof(false),
    logout(),
  );
  const body = { action: 'verify', factor, code: '123456' };
  for (const status of [422, 422, 403]) {
    expect((await call({ token: aal1, body })).status).toBe(status);
  }
});

test('revalida AAL2, rota tokens próximos al vencimiento y cierra sesión', async () => {
  const refresh: Route = [
    'POST',
    '/auth/v1/token?grant_type=refresh_token',
    session(aal2),
  ];
  upstream(
    refresh,
    getUser('verified'),
    member(),
    proof(false),
    getUser('verified'),
    member(),
    proof(),
    ['POST', '/auth/v1/token?grant_type=refresh_token', null, 400],
    logout(),
  );
  const updated = await call({ token: expired, refresh: 'old' });
  expect(await updated.json()).toEqual({ step: 'verify', factor });
  expect(updated.headers.getSetCookie()[0]).toContain(aal2);
  expect(await (await call({ token: aal2 })).json()).toEqual({ step: 'ready' });
  expect(await (await call({ refresh: 'expired' })).json()).toEqual({
    step: 'login',
  });
  const ended = await call({ token: aal2, body: { action: 'logout' } });
  expect(ended.headers.getSetCookie()[0]).toMatch(/Max-Age=0$/u);
});

test('el cambio de contraseña exige un secreto fuerte, credencial actual y AAL2', async () => {
  const ready = [getUser('verified'), member(), proof()];
  upstream(
    ...ready,
    ...ready,
    signIn({}, 401),
    ...ready,
    signIn({}, 429),
    ...ready,
    signIn(),
    logout(),
    ['PUT', '/auth/v1/user', user('verified')],
    logout('global'),
  );
  const change = {
    action: 'password',
    current: credentials.password,
    password: strong,
  };
  expect(
    (await call({ token: aal2, body: { ...change, password: 'weak' } })).status,
  ).toBe(422);
  expect((await call({ token: aal2, body: change })).status).toBe(422);
  expect((await call({ token: aal2, body: change })).status).toBe(429);
  expect(
    await (await call({ token: aal2, body: change })).json(),
  ).toMatchObject({ step: 'login' });
});

test('un TOTP consumido se rechaza antes del reto. Solo sale una huella HMAC hacia la RPC', async () => {
  const mock = upstream(getUser('verified'), member(), unused(false));
  const res = await call({
    token: aal1,
    body: { action: 'verify', factor, code: '123456' },
  });
  expect(res.status).toBe(422);
  expect(mock).toHaveBeenCalledTimes(3);
  expect(JSON.parse(String(mock.mock.lastCall?.[1].body))).toEqual({
    p_consume: false,
    p_digest: expect.stringMatching(/^[a-f\d]{64}$/u),
  });
});

test('consumo concurrente se rechaza aun si el proveedor devolvió una sesión', async () => {
  upstream(
    getUser('verified'),
    member(),
    unused(),
    ['POST', '/auth/v1/factors/' + factor + '/challenge', { id: challenge }],
    ['POST', '/auth/v1/factors/' + factor + '/verify', session(aal2)],
    proof(),
    unused(false),
    logout(),
  );
  const res = await call({
    token: aal1,
    body: { action: 'verify', factor, code: '123456' },
  });
  expect(res.status).toBe(422);
  expect(
    res.headers.getSetCookie().every((cookie) => cookie.endsWith('Max-Age=0')),
  ).toBe(true);
});

test('habilita HTTP local solo para fixtures, trata JWT malformado y expone fallo de refresh', async () => {
  const local = 'http://127.0.0.1:4173';
  const env = {
    CATALOG_SUPABASE_URL: 'http://127.0.0.1:54321',
    CATALOG_PUBLISHABLE_KEY: 'ey-local',
    CONSENT_HASH_SECRET: 'synthetic hashing input for fixtures',
  };
  expect(await (await call({ host: local, env })).json()).toEqual({
    step: 'login',
  });
  upstream(getUser('verified'), member(), [
    'POST',
    '/auth/v1/token?grant_type=refresh_token',
    null,
    500,
  ]);
  expect(await (await call({ token: 'malformed' })).json()).toEqual({
    step: 'verify',
    factor,
  });
  expect((await call({ refresh: 'test-refresh' })).status).toBe(503);
});

test('una sesión revocada y un segundo factor ajeno cierran las rutas de acción', async () => {
  upstream(
    ['GET', '/auth/v1/user', null, 401],
    getUser('verified'),
    member(),
    proof(),
  );
  expect((await call({ token: aal1 })).headers.getSetCookie()[0]).toMatch(
    /Max-Age=0$/u,
  );
  expect(
    (
      await call({
        token: aal2,
        body: { action: 'verify', factor, code: '123456' },
      })
    ).status,
  ).toBe(403);
});

test('el servidor conserva el reto ante password inválido o rechazado por Auth', async () => {
  const ready = [getUser('verified'), member(), proof()];
  const body = {
    action: 'password',
    current: credentials.password,
    password: strong,
  };
  upstream(
    ...Array.from({ length: 6 }, () => ready).flat(),
    signIn(),
    logout(),
    ['PUT', '/auth/v1/user', null, 422],
  );
  for (const password of [
    'A7!' + 'á'.repeat(65),
    'alllowercase777!',
    'ALLUPPERCASE777!',
    'MayusculasSinNumero!',
    'SinSimbolo12345',
    credentials.password,
  ]) {
    expect(
      (await call({ token: aal2, body: { ...body, password } })).status,
    ).toBe(422);
  }
  upstream(...ready, signIn(), logout(), ['PUT', '/auth/v1/user', null, 422]);
  expect((await call({ token: aal2, body })).status).toBe(422);
});

test('revocaciones fallidas limpian cookies y errores de comprobación no habilitan el panel', async () => {
  upstream(
    ['POST', '/auth/v1/logout?scope=local', null, 500],
    ['POST', '/auth/v1/logout?scope=local', null, 401],
    getUser('verified'),
    ['POST', '/rest/v1/rpc/is_current_admin', null, 403],
    logout(),
    ['GET', '/auth/v1/user', null, 500],
    getUser('verified'),
    ['POST', '/rest/v1/rpc/is_current_admin', null, 500],
  );
  const command = { action: 'logout' };
  for (const status of [503, 200]) {
    const response = await call({ token: aal2, body: command });
    expect(response.status).toBe(status);
    expect(response.headers.getSetCookie()).toHaveLength(2);
    expect(response.headers.getSetCookie()[0]).toMatch(/Max-Age=0$/u);
  }
  expect((await call({ token: aal2 })).status).toBe(403);
  expect((await call({ token: aal2 })).status).toBe(503);
  expect((await call({ token: aal2 })).status).toBe(503);
});

test('un fallo de Supabase al inscribir o verificar devuelve 503 sin elevar', async () => {
  const route = '/auth/v1/factors/' + factor;
  const body = { action: 'verify', factor, code: '123456' };
  const challengeOk: Route = ['POST', route + '/challenge', { id: challenge }];
  upstream(
    getUser('unverified'),
    member(),
    ['DELETE', route, null, 500],
    getUser(),
    member(),
    ['POST', '/auth/v1/factors', null, 500],
    getUser('verified'),
    member(),
    unused(),
    ['POST', route + '/challenge', null, 500],
    getUser('verified'),
    member(),
    unused(),
    challengeOk,
    ['POST', route + '/verify', null, 500],
    getUser('verified'),
    member(),
    unused(),
    challengeOk,
    ['POST', route + '/verify', session(aal2)],
    ['POST', '/rest/v1/rpc/can_admin_write', null, 500],
    logout(),
  );
  for (const action of [
    { action: 'enroll' },
    { action: 'enroll' },
    body,
    body,
    body,
  ]) {
    const response = await call({ token: aal1, body: action });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('ready');
  }
});

test('una cookie de refresh válida no rota el token antes del umbral', async () => {
  const mock = upstream(getUser('verified'), member(), proof());
  expect(await (await call({ token: aal2, refresh: 'test' })).json()).toEqual({
    step: 'ready',
  });
  expect(mock).toHaveBeenCalledTimes(3);
  const anonymous = await onRequestGet({
    request: new Request(site + '/api/admin/session'),
    env: {
      CATALOG_SUPABASE_URL: origin,
      CATALOG_PUBLISHABLE_KEY: 'sb_publishable_test',
      CONSENT_HASH_SECRET: 'synthetic hashing input for fixtures',
    },
    waitUntil() {},
  });
  expect(await anonymous.json()).toEqual({ step: 'login' });
});

test('el catálogo exige una sesión AAL2 verificada y usa el token rotado solo en servidor', async () => {
  const env = {
    CATALOG_SUPABASE_URL: origin,
    CATALOG_PUBLISHABLE_KEY: 'sb_publishable_test',
    CONSENT_HASH_SECRET: 'synthetic hashing input for fixtures',
  };
  const authorize = (host = site, cookie = '') =>
    authorizeAdmin({
      request: new Request(host + '/api/admin/catalog', {
        headers: { Cookie: cookie },
      }),
      env,
      waitUntil() {},
    });
  expect(await authorize('https://preview.invalid')).toMatchObject({
    status: 403,
  });
  expect(await authorize()).toMatchObject({ status: 401 });
  upstream(
    ['GET', '/auth/v1/user', null, 401],
    getUser('verified'),
    ['POST', '/auth/v1/token?grant_type=refresh_token', session(aal2)],
    getUser('verified'),
    proof(),
    ['POST', '/rest/v1/rpc/admin_get_catalog_v1', { version: 42 }],
  );
  expect(await authorize(site, '__Secure-exp-admin=' + aal1)).toMatchObject({
    status: 401,
  });
  expect(await authorize(site, '__Secure-exp-admin=' + aal1)).toMatchObject({
    status: 403,
  });
  const admin = await authorize(site, '__Secure-exp-refresh=test-refresh');
  expect(admin.cookies).toHaveLength(2);
  expect(
    await (
      await admin.rpc?.('admin_get_catalog_v1', { family_slug: null })
    )?.json(),
  ).toEqual({ version: 42 });
});
