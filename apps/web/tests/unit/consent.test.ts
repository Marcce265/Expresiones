import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet, onRequestPost } from '../../functions/api/consent';

const origin = 'https://expresiones-astro-staging.pages.dev';
const env = {
  CONSENT_STAGING_SUPABASE_URL: 'https://clvxfpvkufuixfraqwil.supabase.co',
  CONSENT_STAGING_SUPABASE_SECRET: 'sb_secret_fixture',
  CONSENT_TURNSTILE_SECRET: '0xFixture',
  CONSENT_HASH_SECRET: 'a'.repeat(32),
};
const claim = {
  id: '1aae3057-caf9-46bf-9458-2a9811274120',
  context: 'checkout_coordination',
  token: 'fixture',
  privacyAccepted: true,
  termsAccepted: true,
};
const request = (body: string, source = origin, type = 'application/json') =>
  new Request(`${origin}/api/consent`, {
    method: 'POST',
    headers: {
      Origin: source,
      'Content-Type': type,
      'CF-Connecting-IP': '192.0.2.1',
    },
    body,
  });

afterEach(() => vi.unstubAllGlobals());
describe('pasarela de consentimiento', () => {
  it('rechaza otro origen, tipo no admitido y ausencia de configuración', async () => {
    expect(
      (
        await onRequestPost({
          env,
          request: request('{}', 'https://example.invalid'),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await onRequestPost({
          env,
          request: request('{}', origin, 'text/plain'),
        })
      ).status,
    ).toBe(415);
    expect(
      (await onRequestPost({ env: {}, request: request('{}') })).status,
    ).toBe(503);
    expect(
      (
        await onRequestPost({
          env: {
            ...env,
            CONSENT_STAGING_SUPABASE_URL:
              'https://wxoaedvqeuynzinzazsj.supabase.co',
          },
          request: request('{}'),
        })
      ).status,
    ).toBe(503);
  });

  it('rechaza JSON inválido, cuerpos grandes y consentimiento incompleto', async () => {
    for (const body of [
      '!',
      'x'.repeat(4097),
      JSON.stringify({ ...claim, privacyAccepted: false }),
    ]) {
      expect(
        (await onRequestPost({ env, request: request(body) })).status,
      ).toBe(400);
    }
  });

  it('valida hostname y acción de Turnstile antes de escribir', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      Response.json({
        success: true,
        hostname: 'example.invalid',
        action: 'consent',
      }),
    );
    vi.stubGlobal('fetch', fetcher);
    expect(
      (await onRequestPost({ env, request: request(JSON.stringify(claim)) }))
        .status,
    ).toBe(403);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    [200, 204],
    [429, 429],
    [400, 409],
    [500, 503],
  ])('traduce estado %s a %s', async (upstream, status) => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          hostname: new URL(origin).hostname,
          action: 'consent',
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: upstream }));
    vi.stubGlobal('fetch', fetcher);
    const result = await onRequestPost({
      env,
      request: request(JSON.stringify(claim)),
    });
    expect(result.status).toBe(status);
    expect(result.headers.get('cache-control')).toBe('no-store');
    const write = JSON.parse(String(fetcher.mock.calls[1]?.[1].body)) as Record<
      string,
      unknown
    >;
    expect(write).toEqual({
      request_id: claim.id,
      consent_context: claim.context,
      client_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(JSON.stringify(write)).not.toContain('192.0.2.1');
  });
});

describe('pasarela en fallo', () => {
  it('no escribe con un token inválido, dependencia caída o acción incorrecta', async () => {
    for (const upstream of [
      new Response(null, { status: 500 }),
      Response.json({ success: false }),
      Response.json({
        success: true,
        hostname: new URL(origin).hostname,
        action: 'other',
      }),
    ]) {
      const fetcher = vi.fn().mockResolvedValue(upstream);
      vi.stubGlobal('fetch', fetcher);
      expect([403, 503]).toContain(
        (await onRequestPost({ env, request: request(JSON.stringify(claim)) }))
          .status,
      );
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('upstream')));
    expect(
      (await onRequestPost({ env, request: request(JSON.stringify(claim)) }))
        .status,
    ).toBe(503);
  });

  it('exige la dirección del edge y rechaza valores incompatibles', async () => {
    const noAddress = request(JSON.stringify(claim));
    noAddress.headers.delete('CF-Connecting-IP');
    expect((await onRequestPost({ env, request: noAddress })).status).toBe(403);
    const invalidAddress = request(JSON.stringify(claim));
    invalidAddress.headers.set('CF-Connecting-IP', 'not-ip');
    expect((await onRequestPost({ env, request: invalidAddress })).status).toBe(
      403,
    );
    expect(
      (
        await onRequestPost({
          env,
          request: new Request(`${origin}/api/consent`, {
            method: 'POST',
            headers: {
              Origin: origin,
              'Content-Type': 'application/json',
              'CF-Connecting-IP': '192.0.2.1',
            },
          }),
        })
      ).status,
    ).toBe(400);
    for (const body of [
      null,
      {},
      { ...claim, id: 1 },
      { ...claim, id: 'mal' },
      { ...claim, context: 'account_registration' },
      { ...claim, token: 1 },
      { ...claim, token: '' },
      { ...claim, token: 'x'.repeat(2049) },
      { ...claim, termsAccepted: false },
    ]) {
      expect(
        (await onRequestPost({ env, request: request(JSON.stringify(body)) }))
          .status,
      ).toBe(400);
    }
  });

  it('exige las tres credenciales y rechaza URLs ajenas al alias de staging', async () => {
    const input = request(JSON.stringify(claim));
    for (const bindings of [
      { ...env, CONSENT_STAGING_SUPABASE_SECRET: '' },
      { ...env, CONSENT_STAGING_SUPABASE_SECRET: 'sb_publishable_fixture' },
      { ...env, CONSENT_TURNSTILE_SECRET: '' },
      { ...env, CONSENT_HASH_SECRET: '' },
      { ...env, CONSENT_HASH_SECRET: 'corta' },
    ]) {
      expect(
        (await onRequestPost({ env: bindings, request: input })).status,
      ).toBe(503);
    }
    expect(
      (
        await onRequestPost({
          env,
          request: new Request('https://preview.pages.dev/api/consent', {
            method: 'POST',
            headers: { Origin: origin },
          }),
        })
      ).status,
    ).toBe(403);
  });
});

it('solo expone la clave pública en el staging configurado', async () => {
  const consent = new Request(origin + '/api/consent');
  const bindings = { ...env, CONSENT_TURNSTILE_SITE_KEY: '0xFixture' };
  expect(
    onRequestGet({
      request: new Request('https://preview.example.invalid/api/consent'),
      env: bindings,
    }).status,
  ).toBe(403);
  expect(onRequestGet({ request: consent, env }).status).toBe(503);
  expect(
    onRequestGet({
      request: consent,
      env: { ...bindings, CONSENT_TURNSTILE_SITE_KEY: 'invalida' },
    }).status,
  ).toBe(503);
  const response = onRequestGet({ request: consent, env: bindings });
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toEqual({ sitekey: '0xFixture' });
});
