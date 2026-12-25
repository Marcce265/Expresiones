/**
 * Genera las calles propias del mapa: un archivo pequeño por agencia Shalom y otro del local,
 * en `static/data/calles/`. Así el mapa abre siempre, sin pedir nada a otra web.
 *
 *   node scripts/calles.mjs                      # solo lo que falte o se haya mudado; borra lo que ya no existe
 *   node scripts/calles.mjs --todo               # vuelve a bajar todo
 *   node scripts/calles.mjs --tienda=-12.0,-75.2 # además, el local de recojo
 *
 * Datos: OpenStreetMap (licencia ODbL: el crédito se muestra al abrir el mapa y queda en Ayuda).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';

const OUT = 'static/data/calles';
/** Servicios públicos de OpenStreetMap; una petición a la vez en el primero y dos en el segundo. */
const HOSTS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
/** Medio lado del cuadro, en grados (~900 m). */
const HALF = 0.0082;
const UNIT = 1e5;
const BATCH = 5;
const args = process.argv.slice(2);
const all = args.includes('--todo');
const shop = args.find((item) => item.startsWith('--tienda='))?.slice(9).split(',').map(Number);

const agencies = Object.values(JSON.parse(readFileSync('static/data/shalom_agencies.json', 'utf8'))).flat();
const spots = agencies.filter((item) => item && Number.isFinite(item.latitude) && Number.isFinite(item.longitude)).map((item) => ({ id: String(item.id), lat: item.latitude, lng: item.longitude }));
if (shop?.length === 2 && shop.every(Number.isFinite)) spots.unshift({ id: 'tienda', lat: shop[0], lng: shop[1] });
mkdirSync(OUT, { recursive: true });
/** ¿El archivo es de ese lugar? Si la sede se mudó más de ~80 m, se baja otra vez. */
function current(spot) {
	const path = `${OUT}/${spot.id}.json`;
	if (!existsSync(path)) return false;
	const [lat, lng] = JSON.parse(readFileSync(path, 'utf8')).c;
	return Math.hypot(lat - spot.lat, lng - spot.lng) < 0.0007;
}
const known = new Set(['tienda', ...spots.map((spot) => spot.id)]);
for (const file of readdirSync(OUT)) if (file.endsWith('.json') && !known.has(file.slice(0, -5))) unlinkSync(`${OUT}/${file}`);
const pending = spots.filter((spot) => all || !current(spot));

const level = { motorway: 3, trunk: 3, primary: 3, secondary: 2, tertiary: 2 };
const places = /^(hospital|clinic|marketplace|university|college|school|police|bus_station|townhall|place_of_worship|fuel|bank)$/;

function query(group) {
	const parts = group.flatMap(({ lat, lng }) => {
		const box = [lat - HALF, lng - HALF, lat + HALF, lng + HALF].map((n) => n.toFixed(5)).join(',');
		return [
			`way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|road)(_link)?$"](${box});`,
			`way["leisure"~"^(park|garden|pitch)$"](${box});`,
			`way["natural"~"^(water|coastline)$"](${box});`,
			`way["waterway"~"^(river|canal)$"](${box});`,
			`nwr["amenity"~"${places.source}"]["name"](${box});`
		];
	});
	return `[out:json][timeout:120];(${parts.join('')});out tags geom qt;`;
}

/** Douglas-Peucker en unidades de ~1 m: quita puntos que no cambian el dibujo. */
function simplify(points, limit = 2) {
	if (points.length < 3) return points;
	const [ax, ay] = points[0];
	const [bx, by] = points.at(-1);
	const length = Math.hypot(bx - ax, by - ay);
	let far = 0;
	let index = 0;
	for (let i = 1; i < points.length - 1; i += 1) {
		const [x, y] = points[i];
		const distance = length === 0 ? Math.hypot(x - ax, y - ay) : Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length;
		if (distance > far) [far, index] = [distance, i];
	}
	if (far <= limit) return [points[0], points.at(-1)];
	return [...simplify(points.slice(0, index + 1), limit).slice(0, -1), ...simplify(points.slice(index), limit)];
}
/** Primer punto absoluto y el resto como diferencias: ocupa mucho menos. */
const pack = (points) => points.flatMap(([x, y], i) => (i === 0 ? [x, y] : [x - points[i - 1][0], y - points[i - 1][1]]));

function build({ lat, lng }, elements) {
	const edge = Math.round(HALF * UNIT);
	const out = { c: [Number(lat.toFixed(6)), Number(lng.toFixed(6))], h: edge, r: [], v: [], a: [], n: [] };
	const local = (p) => [Math.round((p.lon - lng) * UNIT), Math.round((p.lat - lat) * UNIT)];
	const inside = ([x, y]) => Math.abs(x) <= edge && Math.abs(y) <= edge;
	const seen = new Set();
	for (const item of elements) {
		const tags = item.tags ?? {};
		if (tags.amenity && tags.name) {
			const middle = item.type === 'node' ? item : item.bounds && { lat: (item.bounds.minlat + item.bounds.maxlat) / 2, lon: (item.bounds.minlon + item.bounds.maxlon) / 2 };
			if (!middle) continue;
			const point = local(middle);
			if (inside(point) && !seen.has(tags.name)) {
				seen.add(tags.name);
				out.n.push([tags.name.slice(0, 40), ...point]);
			}
			continue;
		}
		const points = (item.geometry ?? []).filter(Boolean).map(local);
		if (points.length < 2) continue;
		// Tramos que pasan por el cuadro, con el punto anterior y el siguiente para que lleguen al borde.
		if (tags.leisure || tags.natural === 'water') {
			if (points.some(inside)) out.a.push([tags.natural ? 1 : 0, pack(simplify(points))]);
			continue;
		}
		let run = [];
		const runs = [];
		points.forEach((point, i) => {
			const near = inside(point) || (points[i - 1] && inside(points[i - 1])) || (points[i + 1] && inside(points[i + 1]));
			if (near) run.push(point);
			else if (run.length) {
				runs.push(run);
				run = [];
			}
		});
		if (run.length) runs.push(run);
		for (const part of runs) {
			if (part.length < 2) continue;
			if (tags.highway) out.r.push([level[tags.highway.replace('_link', '')] ?? 1, (tags.name ?? '').slice(0, 44), pack(simplify(part))]);
			else out.v.push([tags.natural === 'coastline' ? 1 : 0, pack(simplify(part))]);
		}
	}
	const near = (item) => Math.hypot(item[1], item[2]);
	out.n = out.n.sort((a, b) => near(a) - near(b)).slice(0, 24);
	return out;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function ask(group, host) {
	for (let attempt = 1; attempt <= 6; attempt += 1) {
		try {
			const response = await fetch(host, { method: 'POST', body: new URLSearchParams({ data: query(group) }), headers: { 'User-Agent': 'store-map-builder/1.0' }, signal: AbortSignal.timeout(150_000) });
			if (response.ok) {
				const data = await response.json();
				if (!data.remark) return data.elements;
			}
		} catch {
			// Servidor ocupado: se espera y se repite.
		}
		await wait(5000 * attempt);
	}
	return null;
}

const groups = [];
for (let i = 0; i < pending.length; i += BATCH) groups.push(pending.slice(i, i + BATCH));
let done = 0;
let failed = 0;
await Promise.all(
	HOSTS.map(async (host) => {
		for (let group = groups.shift(); group; group = groups.shift()) {
			const elements = await ask(group, host);
			if (elements === null) {
				failed += group.length;
				continue;
			}
			for (const spot of group) writeFileSync(`${OUT}/${spot.id}.json`, JSON.stringify(build(spot, elements)));
			done += group.length;
			console.log(`${done}/${pending.length}`);
		}
	})
);
console.log(`listo: ${done}, sin bajar: ${failed}`);
process.exitCode = failed ? 1 : 0;
