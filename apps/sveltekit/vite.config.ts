import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { earlyScriptHash } from './scripts/huella.mjs';

// Origen del Supabase que usa la web (de .env), para la política de seguridad de contenido.
const supabaseEnv = loadEnv('', '.', 'PUBLIC_');
type Origin = `https://${string}.${string}`;
const supabaseOrigin: Origin = (() => {
	try {
		return new URL(supabaseEnv.PUBLIC_SUPABASE_URL ?? '').origin as Origin;
	} catch {
		return 'https://*.supabase.co';
	}
})();

// Microsoft Clarity (mapa de calor, solo con consentimiento): dominios oficiales según
// learn.microsoft.com/clarity/setup-and-installation/clarity-csp (`*.clarity.ms` y `c.bing.com`).
const clarityScript = ['https://www.clarity.ms', 'https://*.clarity.ms'] as const;
const clarityConnect = ['https://*.clarity.ms'] as const;
const clarityImg = ['https://*.clarity.ms', 'https://c.bing.com'] as const;

// Google Analytics sin publicidad (solo con consentimiento): dominios oficiales según
// developers.google.com/tag-platform/security/guides/csp.
const googleScript = ['https://www.googletagmanager.com'] as const;
const googleConnect = ['https://www.googletagmanager.com', 'https://*.google-analytics.com', 'https://*.google.com'] as const;
const googleImg = ['https://www.googletagmanager.com', 'https://*.google-analytics.com'] as const;

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// El shell se prerenderiza; las rutas dinámicas y el catálogo se resuelven en el
			// cliente a través del fallback SPA.
			adapter: adapter({ fallback: '200.html' }),
			// Los estilos de la tienda van dentro de la página: lo primero se pinta sin esperar otros archivos.
			inlineStyleThreshold: 42_000,
			// La web vive en la raíz del dominio: con direcciones absolutas los estilos entran tal cual.
			paths: { relative: false },
			// Política de seguridad de contenido: solo scripts propios (con hash los que genera
			// SvelteKit), sin scripts en línea ajenos; conexiones solo a Supabase.
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': ['self', earlyScriptHash(), 'wasm-unsafe-eval', ...clarityScript, ...googleScript],
					'worker-src': ['self', 'blob:'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:', supabaseOrigin, 'https://tile.openstreetmap.org', ...clarityImg, ...googleImg],
					'font-src': ['self', 'data:'],
					'connect-src': ['self', supabaseOrigin, supabaseOrigin.replace('https://', 'wss://') as `wss://${string}.${string}`, ...clarityConnect, ...googleConnect],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'manifest-src': ['self']
				}
			}
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}', 'tests/unit/**/*.test.ts'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
