// Verifica en el build que ninguna ruta de la tienda (ni el arranque de la app) descarga código del
// panel ni supabase-js. Uso: pnpm build && node scripts/check-admin-isolation.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const client = join('.svelte-kit', 'output', 'client');
const manifest = JSON.parse(readFileSync(join(client, '.vite', 'manifest.json'), 'utf8'));
const byFile = new Map(Object.values(manifest).map((entry) => [entry.file, entry]));
const keyOf = new Map(Object.entries(manifest).map(([key, entry]) => [entry.file, key]));

// Marcas que solo existen en el panel: RPC de escritura, flujo de sesión y MFA, supabase-js el decodificador HEIC y el convertidor a WebP (WASM).
const markers = ['admin_save_catalog_family', 'admin_delete_catalog_family', 'admin_reorder_families', 'signInWithPassword', 'challengeAndVerify', 'GoTrueClient', 'heif_context_read_from_memory', 'webp_enc'];

const text = (file) => readFileSync(join(client, file), 'utf8');
function closure(entry) {
	const seen = new Set();
	const visit = (key) => {
		const item = manifest[key];
		if (!item || seen.has(item.file)) return;
		seen.add(item.file);
		for (const next of [...(item.imports ?? []), ...(item.dynamicImports ?? [])]) visit(next);
	};
	visit(entry);
	return seen;
}

const nodes = Object.keys(manifest).filter((key) => /client-optimized\/nodes\/\d+\.js$/.test(key));
const entries = Object.keys(manifest).filter((key) => /runtime\/client\/(entry|client-entry)\.js$/.test(key));
const adminNodes = nodes.filter((key) => closure(key).size > 0 && [...closure(key)].some((file) => markers.some((m) => text(file).includes(m))));
if (adminNodes.length !== 1) {
	console.error(`Se esperaba exactamente 1 nodo con código del panel y hay ${adminNodes.length}: ${adminNodes.join(', ')}`);
	process.exit(1);
}
const adminNode = adminNodes[0];
const storeRoots = [...nodes.filter((key) => key !== adminNode), ...entries];
const problems = [];
for (const root of storeRoots) {
	for (const file of closure(root)) {
		const hit = markers.find((m) => text(file).includes(m));
		if (hit) problems.push(`${keyOf.get(root)} descarga ${file} (contiene «${hit}»)`);
	}
}
const adminOnly = [...closure(adminNode)].filter((file) => markers.some((m) => text(file).includes(m)));
console.log(`Nodo del panel: ${adminNode}`);
console.log(`Archivos con código del panel o supabase-js: ${adminOnly.join(', ')}`);
console.log(`Rutas y entradas de la tienda revisadas: ${storeRoots.length}`);
if (problems.length > 0) {
	console.error('AISLAMIENTO ROTO:\n' + problems.join('\n'));
	process.exit(1);
}
console.log('OK: ningún archivo alcanzable desde la tienda contiene código del panel ni supabase-js.');
