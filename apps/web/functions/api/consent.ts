interface ConsentBindings {
  CONSENT_STAGING_SUPABASE_URL?: string;
  CONSENT_STAGING_SUPABASE_SECRET?: string;
  CONSENT_TURNSTILE_SECRET?: string;
  CONSENT_TURNSTILE_SITE_KEY?: string;
  CONSENT_HASH_SECRET?: string;
}

interface ConsentContext {
  request: Request;
  env: ConsentBindings;
}

const hostname = 'expresiones-astro-staging.pages.dev';
const origin = `https://${hostname}`;
const stagingSupabase = 'https://clvxfpvkufuixfraqwil.supabase.co';
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const limit = 4096;

function response(status: number) {
  return new Response(null, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Missing body');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let body = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new Error('Request too large');
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } finally {
    reader.releaseLock();
  }
}

function validPayload(value: unknown): value is {
  id: string;
  context: 'checkout_coordination' | 'cookie_notice';
  token: string;
  termsAccepted: true;
  privacyAccepted: true;
} {
  if (!value || typeof value !== 'object') return false;
  const fields = value as Record<string, unknown>;
  return (
    Object.keys(fields).length === 5 &&
    typeof fields.id === 'string' &&
    uuid.test(fields.id) &&
    (fields.context === 'checkout_coordination' ||
      fields.context === 'cookie_notice') &&
    typeof fields.token === 'string' &&
    fields.token.length > 0 &&
    fields.token.length <= 2048 &&
    fields.termsAccepted === true &&
    fields.privacyAccepted === true
  );
}

async function hashClient(address: string, secret: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const date = new Date().toISOString().slice(0, 10);
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${date}:${address}`),
  );
  return Array.from(new Uint8Array(signature), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export function onRequestGet({ request, env }: ConsentContext) {
  if (new URL(request.url).origin !== origin) return response(403);
  const sitekey = env.CONSENT_TURNSTILE_SITE_KEY;
  if (!sitekey || !/^0x[\w-]+$/u.test(sitekey)) return response(503);

  return Response.json(
    { sitekey },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function onRequestPost({ request, env }: ConsentContext) {
  if (
    new URL(request.url).origin !== origin ||
    request.headers.get('Origin') !== origin
  )
    return response(403);
  if (
    !/^application\/json(?:\s*;|$)/i.test(
      request.headers.get('Content-Type') ?? '',
    )
  )
    return response(415);

  const {
    CONSENT_STAGING_SUPABASE_URL: supabase,
    CONSENT_STAGING_SUPABASE_SECRET: apiKey,
    CONSENT_TURNSTILE_SECRET: turnstile,
    CONSENT_HASH_SECRET: hashSecret,
  } = env;
  if (
    supabase !== stagingSupabase ||
    !apiKey?.startsWith('sb_secret_') ||
    !turnstile?.startsWith('0x') ||
    !hashSecret ||
    hashSecret.length < 32
  ) {
    return response(503);
  }

  const address = request.headers.get('CF-Connecting-IP');
  if (!address || !/^[0-9a-f:.]{3,45}$/i.test(address)) return response(403);

  let body: unknown;
  try {
    body = await readBody(request);
  } catch {
    return response(400);
  }
  if (!validPayload(body)) return response(400);

  try {
    const captcha = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        body: new URLSearchParams({
          secret: turnstile,
          response: body.token,
          remoteip: address,
          idempotency_key: body.id,
        }),
        redirect: 'manual',
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!captcha.ok) return response(503);
    const result = (await captcha.json()) as {
      success?: boolean;
      hostname?: string;
      action?: string;
    };
    if (
      !result.success ||
      result.hostname !== hostname ||
      result.action !== 'consent'
    )
      return response(403);

    const write = await fetch(
      `${supabase}/rest/v1/rpc/record_legal_consent_v1`,
      {
        method: 'POST',
        headers: { apikey: apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: body.id,
          consent_context: body.context,
          client_hash: await hashClient(address, hashSecret),
        }),
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      },
    );
    if (write.ok) return response(204);
    return response(
      write.status === 429 ? 429 : write.status === 400 ? 409 : 503,
    );
  } catch {
    return response(503);
  }
}
