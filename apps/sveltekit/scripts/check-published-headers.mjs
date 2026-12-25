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
if (!/name="google-site-verification"/.test(await (await fetch(base)).text())) problems.push('Falta el código de Google Search Console en el inicio.');
// Lo que agrega Cloudflare (`functions/`): el mapa con los productos y cada ficha con su título, foto y precio.
const map = await (await fetch(new URL('/sitemap.xml', base))).text();
const product = /<loc>([^<]*\/producto\/[^<]*)<\/loc>/.exec(map)?.[1];
if (!product) problems.push('El mapa del sitio no trae los productos.');
else {
	const page = await fetch(new URL(new URL(product).pathname, base));
	const html = await page.text();
	for (const [what, pattern] of [['título', /<title>[^<]+<\/title>/], ['foto', /property="og:image"/], ['precio', /"priceCurrency":"PEN"/]]) if (!pattern.test(html)) problems.push(`La ficha llega sin ${what} para Google y WhatsApp.`);
	if (!page.headers.has('content-security-policy') || !page.headers.has('strict-transport-security')) problems.push('La ficha llega sin cabeceras de seguridad.');
}
console.log(problems.length === 0 ? 'Cabeceras correctas.' : problems.join('\n'));
process.exitCode = problems.length === 0 ? 0 : 1;
