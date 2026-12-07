import { describe, expect, it } from 'vitest';
import { withSecurityHeaders } from '../../functions/security-headers';

describe('cabeceras compartidas de Pages', () => {
  it('protege respuestas de Functions y mantiene método, caché y cuerpo', async () => {
    const input = new Response('ok', {
      status: 201,
      statusText: 'Created',
      headers: { 'Cache-Control': 'no-store' },
    });
    const result = withSecurityHeaders(
      input,
      new URL('https://stage.example.invalid/api/catalog'),
    );
    expect(result.status).toBe(201);
    expect(await result.text()).toBe('ok');
    expect(result.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(result.headers.get('X-Frame-Options')).toBe('DENY');
    expect(result.headers.get('Strict-Transport-Security')).toBe(
      'max-age=31536000',
    );
    expect(result.headers.get('Cache-Control')).toBe('no-store');
    expect(result.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(result.headers.get('Content-Security-Policy')).toContain(
      "default-src 'none'",
    );
  });

  it('preserva CSP específica, cookies de sesión y la ausencia de HSTS local', () => {
    const headers = new Headers({
      'Content-Security-Policy':
        "default-src 'self'; frame-src https://www.openstreetmap.org",
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'geolocation=(self)',
    });
    headers.append('Set-Cookie', 'test=uno; HttpOnly');
    headers.append('Set-Cookie', 'test2=dos; HttpOnly');
    const result = withSecurityHeaders(
      new Response(null, { status: 304, headers }),
      new URL('http://127.0.0.1'),
    );
    expect(result.status).toBe(304);
    expect(result.headers.get('Strict-Transport-Security')).toBeNull();
    expect(result.headers.get('Content-Security-Policy')).toBe(
      headers.get('Content-Security-Policy'),
    );
    expect(result.headers.get('Permissions-Policy')).toBe('geolocation=(self)');
    expect(result.headers.get('Referrer-Policy')).toBe('same-origin');
    expect(result.headers.getSetCookie()).toEqual(headers.getSetCookie());
  });
});
