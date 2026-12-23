// Comprueba las cabeceras de la web ya publicada (solo lectura).
// Uso: node scripts/check-published-headers.mjs https://expresiones-eternas.pages.dev
const base = process.argv[2];
if (!base) throw new Error('Falta la dirección de la web publicada.');
const problems = [];
const read = async (path) => (await fetch(new URL(path, base), { redirect: 'follow' })).headers;
const store = await read('/');
for (const name of ['strict-transport-security', 'x-frame-options', 'x-content-type-options', 'permissions-policy', 'content-security-policy']) {
	if (!store.has(name)) problems.push(`Falta ${name} en la tienda.`);
}
if (/noindex/i.test(store.get('x-robots-tag') ?? '')) problems.push('La tienda pide a los buscadores que no la muestren.');
if (!/noindex/i.test((await read('/admin')).get('x-robots-tag') ?? '')) problems.push('El panel no está oculto a los buscadores.');
console.log(problems.length === 0 ? 'Cabeceras correctas.' : problems.join('\n'));
process.exitCode = problems.length === 0 ? 0 : 1;
