import qr from 'qrcode-generator';
import { z } from 'zod';
import { readBoundedJson } from '../../../src/lib/catalog/document';
import { upstream, type CatalogContext } from '../../catalog-runtime';

const site = 'https://expresiones-astro-staging.pages.dev';
const access = '__Secure-exp-admin';
const refresh = '__Secure-exp-refresh';
const login = z.strictObject({
  action: z.literal('login'),
  email: z.email().max(254),
  password: z.string().min(1).max(72),
});
const verify = z.strictObject({
  action: z.literal('verify'),
  factor: z.uuid(),
  code: z.string().regex(/^\d{6}$/u),
});
const change = z.strictObject({
  action: z.literal('password'),
  current: z.string().min(1).max(72),
  password: z.string().max(72),
});
const payload = z.discriminatedUnion('action', [
  login,
  verify,
  change,
  z.strictObject({ action: z.literal('enroll') }),
  z.strictObject({ action: z.literal('logout') }),
]);
const tokenSchema = z.object({
  access_token: z
    .string()
    .regex(/^[\w.-]+$/u)
    .max(3600),
  refresh_token: z
    .string()
    .regex(/^[\w-]+$/u)
    .max(512),
});
const actorSchema = z.object({
  email: z.email(),
  factors: z
    .array(
      z.object({ id: z.uuid(), factor_type: z.string(), status: z.string() }),
    )
    .optional()
    .default([]),
});
const enrollment = z.object({
  id: z.uuid(),
  totp: z.object({
    secret: z
      .string()
      .regex(/^[A-Z2-7]+$/u)
      .max(128),
    uri: z.string().startsWith('otpauth://totp/').max(1500),
  }),
});
type Tokens = z.output<typeof tokenSchema>;
type Actor = z.output<typeof actorSchema>;
type Command = z.output<typeof payload>;
type Provider = ReturnType<typeof provider>;
const noSession = { step: 'login' };
const noAccess = 'No pudimos iniciar sesión con esos datos.';
const invalidCode = 'El código venció, ya se usó o es incorrecto.';
const unavailable =
  'El acceso está temporalmente indisponible. Inténtalo otra vez.';

function respond(body: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers({
    'Cache-Control': 'no-store, private',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return Response.json(body, { status, headers });
}

function provider(base: string, key: string) {
  return (path: string, token?: string, method = 'GET', body?: unknown) =>
    fetch(base + path, {
      method,
      headers: {
        apikey: key,
        Accept: 'application/json',
        ...(body instanceof Blob
          ? {
              'Content-Type': body.type,
              'x-upsert': 'false',
              'cache-control': 'max-age=31536000',
            }
          : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      ...(body
        ? { body: body instanceof Blob ? body : JSON.stringify(body) }
        : {}),
    });
}

function cookieScope(local: boolean) {
  return (name: string) => ({
    name: local ? name.replace('__Secure-', '') : name,
    attributes:
      '; Path=/api/admin/; HttpOnly; SameSite=Strict' +
      (local ? '' : '; Secure'),
  });
}

function sessionCookies(local: boolean, tokens?: Tokens) {
  const scope = cookieScope(local);
  return [
    [access, tokens?.access_token],
    [refresh, tokens?.refresh_token],
  ].map(([name, value]) => {
    const { name: cookie, attributes } = scope(name!);
    return (
      cookie +
      '=' +
      (value ?? '') +
      attributes +
      '; Max-Age=' +
      (value ? 3600 * 8 : 0)
    );
  });
}

function extract(request: Request, local: boolean) {
  const cookies =
    request.headers
      .get('cookie')
      ?.split(';')
      .map((part) => part.trim()) ?? [];
  const read = (name: string) => {
    const prefix = cookieScope(local)(name).name + '=';
    const matches = cookies.filter((value) => value.startsWith(prefix));
    const candidate =
      matches.length === 1 ? matches[0]!.slice(prefix.length) : '';
    return /^[\w.-]{1,3600}$/u.test(candidate) ? candidate : '';
  };
  return { token: read(access), renewal: read(refresh) };
}

function readClaims(token: string) {
  // This only chooses which check to attempt. Supabase verifies the signature and RLS.
  try {
    const body = token.split('.')[1]!;
    return JSON.parse(atob(body.replaceAll('-', '+').replaceAll('_', '/'))) as {
      exp?: number;
      aal?: string;
    };
  } catch {
    return {};
  }
}

const rejected = (result: Response) =>
  [400, 401, 403, 422].includes(result.status);

async function check(
  api: Provider,
  operation: 'is_current_admin' | 'can_admin_write' | 'admin_totp_unused_v1',
  token: string,
  body = {},
) {
  const response = await api('/rest/v1/rpc/' + operation, token, 'POST', body);
  if (response.status === 401 || response.status === 403) return false;
  if (!response.ok) throw new Error();
  return (await response.json()) === true;
}

async function revoke(api: Provider, token: string, scope = 'local') {
  const result = await api('/auth/v1/logout?scope=' + scope, token, 'POST');
  if (!result.ok && result.status !== 401 && result.status !== 403)
    throw new Error();
}

async function authenticate(
  api: Provider,
  details: { email: string; password: string },
) {
  const result = await api(
    '/auth/v1/token?grant_type=password',
    undefined,
    'POST',
    details,
  );
  if (rejected(result)) return null;
  if (result.status === 429) return 'limited';
  if (!result.ok) throw new Error();
  return tokenSchema.parse(await result.json());
}

async function getUser(api: Provider, token: string) {
  const result = await api('/auth/v1/user', token);
  if (rejected(result)) return null;
  if (!result.ok) throw new Error();
  return actorSchema.parse(await result.json());
}

function totp(user: Actor) {
  return user.factors.filter(({ factor_type }) => factor_type === 'totp');
}

async function state(api: Provider, user: Actor, token: string) {
  const factor = totp(user).find(({ status }) => status === 'verified');
  if (!factor) return { step: 'enroll' };
  if (
    readClaims(token).aal === 'aal2' &&
    (await check(api, 'can_admin_write', token))
  )
    return { step: 'ready' };
  return { step: 'verify', factor: factor.id };
}

function goodPassword(password: string) {
  return (
    password.length >= 14 &&
    new TextEncoder().encode(password).length <= 72 &&
    /[A-Z]/u.test(password) &&
    /[a-z]/u.test(password) &&
    /[0-9]/u.test(password) &&
    /[^\w\s]/u.test(password)
  );
}

async function digestFor(
  secret: string,
  { factor, code }: z.output<typeof verify>,
) {
  const encode = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encode.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const result = await crypto.subtle.sign(
    'HMAC',
    key,
    encode.encode(['expresiones:admin-totp:v1', factor, code].join(':')),
  );
  return Array.from(new Uint8Array(result), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

const isLocal = (url: URL) =>
  url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);

function environment(context: CatalogContext) {
  const { request, env } = context;
  const url = new URL(request.url);
  const local = isLocal(url);
  const base = upstream(env);
  const key = env.CATALOG_PUBLISHABLE_KEY;
  const hashSecret = env.CONSENT_HASH_SECRET;
  if ((!local && url.origin !== site) || (!local && base?.startsWith('http:')))
    return { status: 403, message: 'Origen no autorizado.' } as const;
  if (
    !base ||
    !key ||
    !hashSecret ||
    hashSecret.length < 32 ||
    !(key.startsWith('sb_publishable_') || (local && key.startsWith('ey')))
  )
    return { status: 503, message: unavailable } as const;
  return { local, hashSecret, api: provider(base, key) } as const;
}

async function renewAccess(
  api: Provider,
  local: boolean,
  token: string,
  renewal: string,
) {
  if (
    !renewal ||
    (token && (readClaims(token).exp ?? 0) > Date.now() / 1000 + 15)
  )
    return { token, cookies: [] };
  const result = await api(
    '/auth/v1/token?grant_type=refresh_token',
    undefined,
    'POST',
    {
      refresh_token: renewal,
    },
  );
  if (rejected(result)) return null;
  if (!result.ok) throw new Error();
  const updated = tokenSchema.parse(await result.json());
  return {
    token: updated.access_token,
    cookies: sessionCookies(local, updated),
  };
}

export async function authorizeAdmin(context: CatalogContext) {
  const config = environment(context);
  if ('status' in config) return { status: config.status, cookies: [] };
  const { api, local } = config;
  const { token, renewal } = extract(context.request, local);
  const session = await renewAccess(api, local, token, renewal);
  if (!session?.token) return { status: 401, cookies: sessionCookies(local) };
  const user = await getUser(api, session.token);
  if (!user) return { status: 401, cookies: sessionCookies(local) };
  if ((await state(api, user, session.token)).step !== 'ready')
    return { status: 403, cookies: session.cookies };
  return {
    cookies: session.cookies,
    rpc: (name: string, payload: Record<string, unknown>) =>
      api('/rest/v1/rpc/' + name, session.token, 'POST', payload),
    storage: {
      upload: (path: string, blob: Blob) =>
        api('/storage/v1/object/catalog/' + path, session.token, 'POST', blob),
      remove: (prefixes: string[]) =>
        api('/storage/v1/object/catalog', session.token, 'DELETE', {
          prefixes,
        }),
    },
  };
}

async function handle(context: CatalogContext, command?: Command) {
  const config = environment(context);
  if ('status' in config)
    return respond({ message: config.message }, config.status);
  const { api, local, hashSecret } = config;
  const { request } = context;
  const clear = sessionCookies(local);
  const { token: original, renewal } = extract(request, local);
  let token = original;
  let cookies: string[];

  if (command?.action === 'login') {
    if (token || renewal)
      return respond(
        { message: 'Cierra la sesión antes de volver a ingresar.' },
        409,
      );
    const authenticated = await authenticate(api, {
      email: command.email,
      password: command.password,
    });
    if (authenticated === 'limited')
      return respond(
        { message: 'Demasiados intentos. Espera antes de volver a ingresar.' },
        429,
      );
    if (!authenticated) return respond({ message: noAccess }, 401, clear);
    token = authenticated.access_token;
    cookies = sessionCookies(local, authenticated);
  } else if (token || renewal) {
    const session = await renewAccess(api, local, token, renewal);
    if (!session) return respond(noSession, 200, clear);
    ({ token, cookies } = session);
  } else {
    return respond(noSession);
  }

  if (command?.action === 'logout') {
    if (token) await revoke(api, token);
    return respond(noSession, 200, clear);
  }

  const user = token ? await getUser(api, token) : null;
  if (!user) return respond(noSession, 200, clear);
  if (!(await check(api, 'is_current_admin', token))) {
    await revoke(api, token);
    return respond({ ...noSession, message: noAccess }, 403, clear);
  }

  const current = await state(api, user, token);
  if (!command || command.action === 'login')
    return respond(current, 200, cookies);

  if (command.action === 'enroll' && current.step === 'enroll') {
    for (const factor of totp(user).filter(
      ({ status }) => status === 'unverified',
    )) {
      const removed = await api(
        '/auth/v1/factors/' + factor.id,
        token,
        'DELETE',
      );
      if (!removed.ok) throw new Error();
    }
    const result = await api('/auth/v1/factors', token, 'POST', {
      factor_type: 'totp',
      issuer: 'Expresiones',
    });
    if (!result.ok) throw new Error();
    const { id, totp: details } = enrollment.parse(await result.json());
    const code = qr(0, 'M');
    code.addData(details.uri);
    code.make();
    return respond(
      {
        step: 'verify',
        factor: id,
        secret: details.secret,
        image: 'data:image/svg+xml;base64,' + btoa(code.createSvgTag(3, 12)),
      },
      200,
      cookies,
    );
  }

  if (
    command.action === 'verify' &&
    current.step !== 'ready' &&
    totp(user).some(({ id }) => id === command.factor)
  ) {
    const digest = await digestFor(hashSecret, command);
    if (
      !(await check(api, 'admin_totp_unused_v1', token, {
        p_digest: digest,
        p_consume: false,
      }))
    )
      return respond({ message: invalidCode }, 422, cookies);
    const route = '/auth/v1/factors/' + command.factor;
    const challenge = await api(route + '/challenge', token, 'POST', {});
    if (rejected(challenge) || challenge.status === 429)
      return respond({ message: invalidCode }, 422, cookies);
    if (!challenge.ok) throw new Error();
    const { id } = z.object({ id: z.uuid() }).parse(await challenge.json());
    const result = await api(route + '/verify', token, 'POST', {
      challenge_id: id,
      code: command.code,
    });
    if (rejected(result) || result.status === 429)
      return respond({ message: invalidCode }, 422, cookies);
    if (!result.ok) throw new Error();
    const elevated = tokenSchema.parse(await result.json());
    try {
      if (!(await check(api, 'can_admin_write', elevated.access_token))) {
        await revoke(api, elevated.access_token);
        return respond(noSession, 403, clear);
      }
      if (
        !(await check(api, 'admin_totp_unused_v1', elevated.access_token, {
          p_digest: digest,
          p_consume: true,
        }))
      ) {
        await revoke(api, elevated.access_token);
        return respond({ ...noSession, message: invalidCode }, 422, clear);
      }
    } catch {
      await revoke(api, elevated.access_token).catch(() => undefined);
      return respond({ ...noSession, message: unavailable }, 503, clear);
    }
    return respond({ step: 'ready' }, 200, sessionCookies(local, elevated));
  }

  if (command.action === 'password' && current.step === 'ready') {
    if (!goodPassword(command.password) || command.current === command.password)
      return respond(
        {
          message:
            'Usa una contraseña nueva de 14 caracteres o más, con mayúscula, minúscula, número y símbolo.',
        },
        422,
        cookies,
      );
    const proved = await authenticate(api, {
      email: user.email,
      password: command.current,
    });
    if (proved === 'limited')
      return respond(
        { message: 'Demasiados intentos. Espera antes de reintentar.' },
        429,
        cookies,
      );
    if (!proved)
      return respond(
        { message: 'La contraseña actual es incorrecta.' },
        422,
        cookies,
      );
    await revoke(api, proved.access_token);
    const result = await api('/auth/v1/user', token, 'PUT', {
      password: command.password,
      current_password: command.current,
    });
    if (rejected(result))
      return respond(
        {
          message:
            'Supabase rechazó el cambio. Vuelve a iniciar sesión e inténtalo de nuevo.',
        },
        422,
        cookies,
      );
    if (!result.ok) throw new Error();
    // GoTrue revokes the other sessions on a password update. Also close this tab.
    await revoke(api, token, 'global');
    return respond(
      {
        ...noSession,
        message: 'Contraseña actualizada. Ingresa con la nueva.',
      },
      200,
      clear,
    );
  }

  return respond(
    { message: 'Completa la verificación administrativa.' },
    403,
    cookies,
  );
}

export async function onRequestPost(context: CatalogContext) {
  const request = context.request;
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return respond({ message: 'Origen no autorizado.' }, 403);
  const body = await readBoundedJson(
    new Response(request.body, { headers: request.headers }),
    4096,
  ).catch(() => null);
  const parsed = payload.safeParse(body);
  if (!parsed.success)
    return respond({ message: 'Revisa los datos ingresados.' }, 400);
  return onSession(context, parsed.data);
}

export function onRequestGet(context: CatalogContext) {
  if (context.request.headers.get('sec-fetch-site') === 'cross-site')
    return respond({ message: 'Origen no autorizado.' }, 403);
  return onSession(context);
}

async function onSession(context: CatalogContext, command?: Command) {
  try {
    return await handle(context, command);
  } catch {
    if (command?.action === 'logout') {
      return respond(
        {
          ...noSession,
          message:
            'Cerramos la sesión en este navegador. Supabase no confirmó la revocación.',
        },
        503,
        sessionCookies(isLocal(new URL(context.request.url))),
      );
    }
    return respond({ message: unavailable }, 503);
  }
}
