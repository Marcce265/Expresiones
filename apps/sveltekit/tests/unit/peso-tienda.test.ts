import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const files = (readdirSync('src', { recursive: true }) as string[]).filter((name) => /\.(svelte|ts)$/.test(name));
const store = files.filter((name) => !/admin|^lib\/icons\//.test(name));
const names = (path: string): string[] => [...readFileSync(path, 'utf8').matchAll(/^\t([a-z0-9_]+): '/gm)].map((match) => match[1]!);

describe('la tienda baja solo lo suyo', () => {
	it('no usa iconos del panel: saldrían vacíos', () => {
		const text = store.map((name) => readFileSync(`src/${name}`, 'utf8')).join('\n');
		const admin = names('src/lib/icons/admin-paths.ts');
		expect(admin.length).toBeGreaterThan(50);
		expect(admin.filter((name) => new RegExp(`['"\`]${name}['"\`]`).test(text))).toEqual([]);
	});
	it('los textos legales completos no entran en la primera carga', () => {
		const layout = readFileSync('src/lib/components/legal/LegalDialog.svelte', 'utf8');
		expect(layout).not.toMatch(/^\s*import .*(LegalDocument|legal\/docs)/m);
	});
	it('la primera página lleva sus estilos y el catálogo se pide desde el inicio', () => {
		const page = readFileSync('src/app.html', 'utf8');
		expect(page).not.toMatch(/<script[^>]+src=/);
		expect(page).toContain('data-catalogo="%catalogo%"');
	});
});
