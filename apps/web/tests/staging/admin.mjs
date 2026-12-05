import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';

const project = 'clvxfpvkufuixfraqwil';
const rest = 'https://' + project + '.supabase.co';
const site = 'https://expresiones-astro-staging.pages.dev';
const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const app = fileURLToPath(new URL('../../', import.meta.url));
const local = process.env.ADMIN_SMOKE_LOCAL_FUNCTION === '1';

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
  dispatch = (req) =>
    (req.method === 'POST' ? onRequestPost : onRequestGet)({
      request: req,
      env,
      waitUntil() {},
    });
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
  return async (command, status = 200, expected) => {
    const req = new Request(site + '/api/admin/session', {
      method: command ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: {
        Origin: site,
        'Content-Type': 'application/json',
        Cookie: Array.from(cookies, ([k, v]) => k + '=' + v).join('; '),
      },
      ...(command ? { body: JSON.stringify(command) } : {}),
    });
    const res = await dispatch(req);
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

test('Staging real: dos administradores, exclusión, recuperación y contraseña', async (t) => {
  try {
    const primary = await createAccount(t, true);
    const secondary = await createAccount(t, true);
    const visitor = await createAccount(t, false);
    const first = browser();
    const second = browser();
    await first(undefined, 200, 'login');
    await first({ ...login(primary), password: 'Contraseña incorrecta' }, 401);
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
      { action: 'password', current: primary.password, password: newPassword },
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
