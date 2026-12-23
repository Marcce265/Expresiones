import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Reglas de `_headers` (Cloudflare Pages) agrupadas por ruta. */
function rules(text: string): Map<string, string[]> {
	const out = new Map<string, string[]>();
	let path = '';
	for (const line of text.split('\n')) {
		if (line.trim() === '' || line.startsWith('#')) continue;
		if (/^\s/.test(line)) out.get(path)?.push(line.trim().toLowerCase());
		else out.set((path = line.trim()), []);
	}
	return out;
}

describe('cabeceras de publicación', () => {
	const headers = rules(readFileSync('static/_headers', 'utf8'));
	const all = headers.get('/*') ?? [];

	it('protege todas las páginas', () => {
		expect(all).toContain('x-frame-options: deny');
		expect(all).toContain('x-content-type-options: nosniff');
		expect(all.some((h) => h.startsWith('strict-transport-security:'))).toBe(true);
		expect(all.some((h) => h.startsWith('permissions-policy:'))).toBe(true);
		expect(all.some((h) => h.startsWith('content-security-policy:') && h.includes("frame-ancestors 'none'"))).toBe(true);
	});

	it('oculta a los buscadores solo el panel, no la tienda', () => {
		expect(all.some((h) => h.startsWith('x-robots-tag:'))).toBe(false);
		expect(headers.get('/admin*')).toContain('x-robots-tag: noindex, nofollow');
	});
});
