/**
 * Copia la lista pública de agencias de Shalom (https://shalom.com.pe/agencias) a
 * `static/data/shalom_agencies.json`, con el límite de paquete que recibe cada una.
 *
 *   node scripts/agencias.mjs && node scripts/calles.mjs   # lista nueva y las calles que falten
 *
 * No reemplaza nada si la respuesta llega incompleta. `--desde=archivo.json` usa una respuesta ya bajada.
 */
import { createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const OUT = 'static/data/shalom_agencies.json';
const BASE = 'https://shalom.com.pe';

async function download() {
	const key = randomBytes(32);
	const headers = { 'X-Requested-With': 'XMLHttpRequest', 'X-Session-Key': key.toString('base64'), Referer: `${BASE}/agencias`, 'User-Agent': 'Mozilla/5.0 (compatible; directory-sync/1.0)' };
	const session = await fetch(`${BASE}/api/local/session`, { headers });
	if (!session.ok) throw new Error(`Sesión: ${session.status}`);
	const cookie = session.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ');
	const response = await fetch(`${BASE}/api/v1/web/agencias/listar`, {
		method: 'POST',
		headers: { ...headers, Cookie: cookie, 'X-Proxy-Token': (await session.json()).csrf, 'Content-Type': 'application/json' },
		body: '{}'
	});
	if (!response.ok) throw new Error(`Lista: ${response.status}`);
	const sealed = await response.json();
	if (sealed.encrypted !== true) throw new Error('Shalom cambió el formato de su respuesta.');
	const raw = Buffer.from(sealed.data, 'base64');
	const open = createDecipheriv('aes-256-cbc', key, raw.subarray(0, 16));
	const body = JSON.parse(Buffer.concat([open.update(raw.subarray(16)), open.final()]).toString('utf8'));
	if (body.success !== true || !Array.isArray(body.data)) throw new Error('Shalom no devolvió una lista válida.');
	return body.data;
}

const text = (value) => String(value ?? '').replace(/Â?\u00a0/gu, ' ').replace(/\s+/gu, ' ').trim();
const flag = (value) => ['1', 'true', 'si', 'sí'].includes(text(value).toLowerCase());
const number = (value) => (text(value) !== '' && Number.isFinite(Number(value)) && Number(value) !== 0 ? Number(value) : null);

function clean(item) {
	const parts = String(item.nombre ?? '').split('/').map(text);
	return {
		id: text(item.ter_id),
		name: text(item.nombre),
		locationName: text(item.lugar_over || item.lugar) || parts[3] || text(item.zona),
		zone: text(item.zona),
		department: text(item.departamento),
		province: text(item.provincia),
		district: parts.length >= 3 ? parts[2] : text(item.zona),
		address: text(item.direccion),
		phone: text(item.telefono),
		latitude: number(item.latitud),
		longitude: number(item.longitud),
		openingHours: text(item.hora_atencion),
		sundayHours: text(item.hora_domingo),
		web: flag(item.web),
		isAgent: flag(item.ter_estado_agente),
		isProPoint: flag(item.ter_estado_pro),
		canReceive: flag(item.destino),
		canSend: flag(item.origen),
		/** Lo que esa sede recibe, tal como lo escribe Shalom; vacío = no indica límite. */
		receives: text(item.ter_categoria_recibe)
	};
}

const from = process.argv.find((item) => item.startsWith('--desde='))?.slice(8);
const agencies = (from ? JSON.parse(readFileSync(from, 'utf8')) : await download()).map(clean);
const shown = agencies.filter((item) => item.web);
const destinations = shown.filter((item) => item.canReceive);
if (agencies.length < 450 || destinations.length < 400 || new Set(agencies.map((item) => item.id)).size !== agencies.length) throw new Error('Lista incompleta o con sedes repetidas: no se cambia nada.');
const lost = destinations.filter((item) => item.latitude === null || item.longitude === null || item.latitude < -19 || item.latitude > 0.5 || item.longitude < -82 || item.longitude > -68);
if (lost.length) throw new Error(`Sin ubicación válida: ${lost.map((item) => item.name).join(', ')}`);
if (destinations.filter((item) => item.receives !== '').length < destinations.length * 0.8) throw new Error('Shalom ya no envía el límite de cada sede: no se cambia nada.');

const before = new Map(JSON.parse(readFileSync(OUT, 'utf8')).agencies.map((item) => [item.id, item]));
const usable = (item) => Boolean(item?.web && item.canReceive);
console.log('nuevas para elegir:', destinations.filter((item) => !usable(before.get(item.id))).map((item) => item.name));
console.log('ya no se pueden elegir:', [...before.values()].filter((item) => usable(item) && !destinations.some((next) => next.id === item.id)).map((item) => item.name));
const updatedAt = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
writeFileSync(OUT, `${JSON.stringify({ source: `${BASE}/agencias`, updatedAt, total: agencies.length, publicTotal: shown.length, agencies })}\n`);
console.log(`guardadas ${agencies.length} sedes; ${destinations.length} de destino`);
