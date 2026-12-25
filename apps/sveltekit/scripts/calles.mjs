/**
 * Genera las calles propias del mapa: un archivo pequeño por agencia Shalom y otro del local,
 * en `static/data/calles/`. Así el mapa abre siempre, sin pedir nada a otra web.
 *
 *   node scripts/calles.mjs                      # solo lo que falte o se haya mudado; borra lo que ya no existe
 *   node scripts/calles.mjs --todo               # vuelve a bajar todo
 *   node scripts/calles.mjs --tienda=-12.0,-75.2 # si el local de recojo se muda
 *
 * Después, `python3 scripts/edificios.py` añade los edificios a los archivos que no los tengan.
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
/** Versión de lo que se guarda: al cambiarla, los archivos viejos se vuelven a bajar. */
const FORMAT = 3;
const args = process.argv.slice(2);
const all = args.includes('--todo');
/** El local: el que se pida o, si no, el que ya estaba guardado. */
const saved = existsSync(`${OUT}/tienda.json`) ? JSON.parse(readFileSync(`${OUT}/tienda.json`, 'utf8')).c : undefined;
const shop = args.find((item) => item.startsWith('--tienda='))?.slice(9).split(',').map(Number) ?? saved;

const agencies = Object.values(JSON.parse(readFileSync('static/data/shalom_agencies.json', 'utf8'))).flat();
const spots = agencies.filter((item) => item && Number.isFinite(item.latitude) && Number.isFinite(item.longitude)).map((item) => ({ id: String(item.id), lat: item.latitude, lng: item.longitude }));
if (shop?.length === 2 && shop.every(Number.isFinite)) spots.unshift({ id: 'tienda', lat: shop[0], lng: shop[1] });
mkdirSync(OUT, { recursive: true });
/** ¿El archivo es de ese lugar? Si la sede se mudó más de ~80 m, se baja otra vez. */
function current(spot) {
	const path = `${OUT}/${spot.id}.json`;
	if (!existsSync(path)) return false;
	const { c: [lat, lng], f } = JSON.parse(readFileSync(path, 'utf8'));
	return f === FORMAT && Math.hypot(lat - spot.lat, lng - spot.lng) < 0.0007;
}
const known = new Set(['tienda', ...spots.map((spot) => spot.id)]);
for (const file of readdirSync(OUT)) if (file.endsWith('.json') && !known.has(file.slice(0, -5))) unlinkSync(`${OUT}/${file}`);
const pending = spots.filter((spot) => all || !current(spot));

/** 3 = vía principal, 2 = avenida, 1 = calle, 0 = pasaje o vereda. */
const level = { motorway: 3, trunk: 3, primary: 3, secondary: 2, tertiary: 2, service: 0, footway: 0, path: 0, steps: 0, track: 0, cycleway: 0 };
/** Tipo de cada lugar en una letra; el mapa le pone su icono (`src/lib/checkout/rotulos.ts`). */
const kinds = {
	h: 'hospital|clinic|doctors',
	s: 'school|kindergarten|college|university|library',
	c: 'place_of_worship',
	m: 'marketplace|supermarket|mall|department_store',
	b: 'bank',
	g: 'fuel',
	t: 'bus_station',
	p: 'police|fire_station|townhall|courthouse',
	v: 'park|garden|stadium|sports_centre|attraction',
	o: 'hotel|hostel|guest_house|museum|theatre|cinema',
	r: 'restaurant|cafe|fast_food',
	f: 'pharmacy|chemist'
};
const letter = Object.fromEntries(Object.entries(kinds).flatMap(([key, list]) => list.split('|').map((kind) => [kind, key])));
/** Sin tipo propio, es una tienda. */
const kindOf = (tags) => letter[tags.amenity] ?? letter[tags.shop] ?? letter[tags.tourism] ?? letter[tags.leisure] ?? (tags.shop ? 'k' : null);
const amenity = [...'hscmbgtprf'].map((key) => kinds[key]).join('|') + '|theatre|cinema';
/** Terrenos con color propio: áreas verdes, agua y recintos (colegios, hospitales). */
const green = /^(park|garden|pitch|golf_course|grass|cemetery|recreation_ground|village_green|forest|meadow|wood)$/;
const campus = /^(hospital|university|college|school|stadium|sports_centre)$/;

function query(group) {
	const parts = group.flatMap(({ lat, lng }) => {
		const box = [lat - HALF, lng - HALF, lat + HALF, lng + HALF].map((n) => n.toFixed(5)).join(',');
		return [
			`way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|road|service|footway|path|steps|track|cycleway)(_link)?$"](${box});`,
			`way["leisure"~"^(park|garden|pitch|golf_course|stadium|sports_centre)$"](${box});`,
			`way["natural"~"^(water|coastline|wood)$"](${box});`,
			`way["waterway"~"^(river|canal)$"](${box});`,
			`way["landuse"~"^(grass|cemetery|recreation_ground|village_green|forest|meadow)$"](${box});`,
			`nwr["amenity"~"^(${amenity})$"]["name"](${box});`,
			`nwr["shop"]["name"](${box});`,
			`nwr["tourism"~"^(hotel|hostel|guest_house|museum|attraction)$"]["name"](${box});`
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

/** Nombre que cabe en el mapa: «Institución Educativa Inicial 324…» pasa a «I.E. 324…», sin cortar palabras. */
function short(name) {
	const text = name.replace(/^instituci[oó]n educativa( (inicial|privada|particular|p[uú]blica|primaria|secundaria))*/iu, 'I.E.').replace(/\s+/gu, ' ').trim();
	if (text.length <= 30) return text;
	const cut = text.slice(0, 30);
	// Sin puntos suspensivos ni una preposición suelta: en el mapa parecería un nombre roto.
	return cut.slice(0, Math.max(cut.lastIndexOf(' '), 12)).replace(/(\s+(de|del|la|las|los|el|y|e|en))+$/iu, '').replace(/[\s,.·-]+$/u, '');
}

/** Mar: la costa de OpenStreetMap siempre deja el agua a su derecha; se cierra por el borde del cuadro en sentido horario. */
function sea(ways, edge) {
	const chains = ways.map((way) => [...way]);
	for (let joined = true; joined; ) {
		joined = false;
		for (const chain of chains) {
			const next = chains.findIndex((other) => other !== chain && String(other[0]) === String(chain.at(-1)));
			if (next < 0) continue;
			chain.push(...chains[next].slice(1));
			chains.splice(next, 1);
			joined = true;
			break;
		}
	}
	/** Recorte de un tramo contra el cuadro (Liang-Barsky). */
	const clip = ([ax, ay], [bx, by]) => {
		let [from, to] = [0, 1];
		for (const [p, q] of [[ax - bx, ax + edge], [bx - ax, edge - ax], [ay - by, ay + edge], [by - ay, edge - ay]]) {
			if (p === 0) {
				if (q < 0) return null;
			} else if (p < 0) from = Math.max(from, q / p);
			else to = Math.min(to, q / p);
		}
		return from >= to ? null : [from, to].map((t) => [Math.round(ax + t * (bx - ax)), Math.round(ay + t * (by - ay))]);
	};
	const parts = [];
	for (const chain of chains) {
		let part = null;
		for (let i = 1; i < chain.length; i += 1) {
			const cut = clip(chain[i - 1], chain[i]);
			if (!cut) continue;
			if (part && String(part.at(-1)) === String(cut[0])) part.push(cut[1]);
			else parts.push((part = [...cut]));
		}
	}
	const onEdge = ([x, y]) => Math.abs(x) >= edge - 1 || Math.abs(y) >= edge - 1;
	const open = parts.filter((part) => onEdge(part[0]) && onEdge(part.at(-1)));
	/** Avance por el borde en sentido horario desde la esquina superior izquierda, de 0 a 4. */
	const along = ([x, y]) => {
		const s = (n) => (n + edge) / (2 * edge);
		if (y >= edge - 1) return s(x);
		if (x >= edge - 1) return 1 + 1 - s(y);
		if (y <= -edge + 1) return 2 + 1 - s(x);
		return 3 + s(y);
	};
	const corners = [[edge, edge], [edge, -edge], [-edge, -edge], [-edge, edge]];
	const rings = [];
	const left = new Set(open);
	for (const start of open) {
		if (!left.has(start)) continue;
		const ring = [];
		let part = start;
		do {
			left.delete(part);
			ring.push(...part);
			const here = along(part.at(-1));
			const ahead = (value) => (((value - here) % 4) + 4) % 4;
			const next = [...left, start].sort((a, b) => ahead(along(a[0])) - ahead(along(b[0])))[0];
			const reach = ahead(along(next[0]));
			for (const corner of corners.map((point, i) => [ahead(i + 1), point]).filter(([far]) => far > 0 && far < reach).sort((a, b) => a[0] - b[0])) ring.push(corner[1]);
			part = next;
		} while (part !== start);
		rings.push(ring);
	}
	return rings;
}

function build({ lat, lng }, elements) {
	const edge = Math.round(HALF * UNIT);
	const out = { f: FORMAT, c: [Number(lat.toFixed(6)), Number(lng.toFixed(6))], h: edge, r: [], v: [], a: [], n: [] };
	const local = (p) => [Math.round((p.lon - lng) * UNIT), Math.round((p.lat - lat) * UNIT)];
	const inside = ([x, y]) => Math.abs(x) <= edge && Math.abs(y) <= edge;
	const seen = new Set();
	const coast = [];
	for (const item of elements) {
		const tags = item.tags ?? {};
		const kind = tags.amenity ?? tags.shop ?? tags.tourism ?? tags.leisure;
		const type = kindOf(tags);
		if (type && tags.name) {
			const middle = item.type === 'node' ? item : item.bounds && { lat: (item.bounds.minlat + item.bounds.maxlat) / 2, lon: (item.bounds.minlon + item.bounds.maxlon) / 2 };
			const point = middle && local(middle);
			if (point && inside(point) && !seen.has(tags.name)) {
				seen.add(tags.name);
				out.n.push([short(tags.name), ...point, type]);
			}
		}
		const points = (item.geometry ?? []).filter(Boolean).map(local);
		if (points.length < 2) continue;
		// Tramos que pasan por el cuadro, con el punto anterior y el siguiente para que lleguen al borde.
		if (tags.natural === 'coastline') {
			coast.push(points);
			continue;
		}
		if (!tags.highway && !tags.waterway) {
			const ground = tags.natural === 'water' ? 1 : [tags.leisure, tags.landuse, tags.natural].some((value) => green.test(value)) ? 0 : campus.test(kind) ? 2 : -1;
			const xs = points.map(([x]) => x);
			const ys = points.map(([, y]) => y);
			const touches = Math.min(...xs) < edge && Math.max(...xs) > -edge && Math.min(...ys) < edge && Math.max(...ys) > -edge;
			if (ground >= 0 && touches) out.a.push([ground, pack(simplify(points))]);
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
			else out.v.push([0, pack(simplify(part))]);
		}
	}
	for (const ring of sea(coast, edge)) out.a.push([1, pack(simplify(ring.slice(0, -1).concat([ring.at(-1)])))]);
	// Cerca de la agencia primero; una tienda o un restaurante cuentan como si estuvieran 200 m más lejos.
	const near = (item) => Math.hypot(item[1], item[2]) + ('kro'.includes(item[3]) ? 200 : 0);
	out.n = out.n.sort((a, b) => near(a) - near(b)).slice(0, 60);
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
			for (const spot of group) {
				const path = `${OUT}/${spot.id}.json`;
				const next = build(spot, elements);
				// Los edificios y los comercios los pone otro programa: si el lugar es el mismo, se conservan.
				const before = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
				if (before && String(before.c) === String(next.c)) for (const key of ['b', 'm']) if (before[key]) next[key] = before[key];
				writeFileSync(path, JSON.stringify(next));
			}
			done += group.length;
			console.log(`${done}/${pending.length}`);
		}
	})
);
console.log(`listo: ${done}, sin bajar: ${failed}`);
process.exitCode = failed ? 1 : 0;
