/** Directorio de agencias Shalom (assets/data/shalom_agencies.json) y reglas de lib/models/shalom_agency.dart. */
export interface ShalomAgency {
	id: string;
	name: string;
	locationName: string;
	zone: string;
	department: string;
	province: string;
	district: string;
	address: string;
	phone: string;
	latitude: number | null;
	longitude: number | null;
	isPublic: boolean;
	canReceive: boolean;
	/** Límite de paquete tal como lo publica Shalom («HASTA 25 KG / 0.12 M3»); vacío = no indica. */
	receives: string;
}

export interface AgencyLimit {
	kg: number;
	/** Tamaño máximo en palabras simples, o vacío si solo cuenta el peso. */
	size: string;
}

export const SHALOM_DIRECTORY_URL = '/data/shalom_agencies.json';

function text(value: unknown): string {
	return value === null || value === undefined ? '' : String(value).trim();
}

function number(value: unknown): number | null {
	if (typeof value === 'number') return Number.isFinite(value) ? value : null;
	const parsed = Number.parseFloat(text(value).replace(',', '.'));
	return Number.isFinite(parsed) ? parsed : null;
}

function flag(value: unknown): boolean {
	if (typeof value === 'boolean') return value;
	if (typeof value === 'number') return value !== 0;
	return ['1', 'true', 'si', 'sí', 'yes'].includes(text(value).toLowerCase());
}

/** `ShalomAgency.fromJson`. */
export function parseAgency(raw: Record<string, unknown>): ShalomAgency {
	return {
		id: text(raw['id'] ?? raw['ter_id']),
		name: text(raw['name'] ?? raw['nombre']),
		locationName: text(raw['locationName'] ?? raw['location_name'] ?? raw['lugar']),
		zone: text(raw['zone'] ?? raw['zona']),
		department: text(raw['department'] ?? raw['departamento']),
		province: text(raw['province'] ?? raw['provincia']),
		district: text(raw['district'] ?? raw['distrito']),
		address: text(raw['address'] ?? raw['direccion']),
		phone: text(raw['phone'] ?? raw['telefono']),
		latitude: number(raw['latitude'] ?? raw['latitud']),
		longitude: number(raw['longitude'] ?? raw['longitud']),
		isPublic: flag(raw['web'] ?? raw['isPublic'] ?? raw['is_public']),
		canReceive: flag(raw['canReceive'] ?? raw['can_receive'] ?? raw['destino']),
		receives: text(raw['receives'] ?? raw['ter_categoria_recibe']),
	};
}

export function parseDirectory(json: unknown): ShalomAgency[] {
	const list = (json as { agencies?: unknown } | null)?.agencies;
	if (!Array.isArray(list)) return [];
	return list
		.filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object')
		.map(parseAgency)
		.filter((agency) => agency.id !== '');
}

/** `publicAgencies`: solo las públicas, ordenadas por departamento y nombre. */
export function publicAgencies(agencies: readonly ShalomAgency[]): ShalomAgency[] {
	return agencies
		.filter((agency) => agency.isPublic)
		.sort((a, b) => {
			if (a.department !== b.department) return a.department < b.department ? -1 : 1;
			const left = displayName(a);
			const right = displayName(b);
			return left < right ? -1 : left > right ? 1 : 0;
		});
}

/** Agencias de destino del selector inline (`_loadDestinations`): sin Huancayo. */
export function destinationAgencies(agencies: readonly ShalomAgency[]): ShalomAgency[] {
	return publicAgencies(agencies).filter(
		(agency) =>
			agency.canReceive &&
			agency.department !== '' &&
			agency.province !== '' &&
			agency.district !== '' &&
			agency.province.trim().toUpperCase() !== 'HUANCAYO',
	);
}

export function displayName(agency: ShalomAgency): string {
	if (agency.locationName.trim() !== '') return agency.locationName.trim();
	if (agency.name.trim() !== '') return agency.name.trim();
	return 'Agencia Shalom';
}

/** `localityLabel`: distrito · provincia · departamento sin repetir. */
export function localityLabel(agency: Pick<ShalomAgency, 'district' | 'province' | 'department'>): string {
	const seen = new Set<string>();
	const parts: string[] = [];
	for (const value of [agency.district, agency.province, agency.department]) {
		const clean = value.trim();
		if (clean !== '' && !seen.has(clean.toLowerCase())) {
			seen.add(clean.toLowerCase());
			parts.push(clean);
		}
	}
	return parts.join(' · ');
}

/** Medidas oficiales de los paquetes M y L de Shalom, y cajas equivalentes a cada volumen. */
const boxes: Readonly<Record<string, AgencyLimit>> = {
	M: { kg: 5, size: '30 × 24 × 20 cm' },
	L: { kg: 10, size: '42 × 30 × 23 cm' },
};
const volumes: Readonly<Record<string, string>> = { '0.12': 'una caja de 50 × 50 × 48 cm', '0.5': 'una caja de 80 × 80 × 78 cm' };

export function agencyLimit(receives: string): AgencyLimit | null {
	const box = /PAQUETE\s+([ML])\b/iu.exec(receives)?.[1];
	if (box) return boxes[box.toUpperCase()]!;
	const match = /([\d.]+)\s*KG(?:\s*\/\s*([\d.]+)\s*M3)?/iu.exec(receives);
	const kg = Number(match?.[1]);
	if (!match || !Number.isFinite(kg) || kg <= 0) return null;
	return { kg, size: match[2] ? (volumes[match[2]] ?? `${match[2]} m³`) : '' };
}

/** Desde aquí entra casi cualquier pedido de la tienda; por debajo conviene avisar. */
export const ROOMY_KG = 75;

export function limitLabel(receives: string): string {
	const limit = agencyLimit(receives);
	if (limit === null) return 'Shalom no indica límite de tamaño';
	if (limit.kg <= 10) return `Solo paquetes chicos, hasta ${limit.kg} kg`;
	return limit.kg >= 1000 ? 'Recibe paquetes de cualquier tamaño' : `Recibe hasta ${limit.kg} kg`;
}

/** La agencia más cercana (hasta 40 km) que recibe paquetes grandes. */
export function roomierAgency(from: ShalomAgency, agencies: readonly ShalomAgency[]): { agency: ShalomAgency; km: number } | null {
	if (from.latitude === null || from.longitude === null) return null;
	let best: { agency: ShalomAgency; km: number } | null = null;
	for (const agency of agencies) {
		if (agency.id === from.id || agency.latitude === null || agency.longitude === null || (agencyLimit(agency.receives)?.kg ?? 0) < ROOMY_KG) continue;
		const km = haversineKm(from.latitude, from.longitude, agency.latitude, agency.longitude);
		if (km <= 40 && (best === null || km < best.km)) best = { agency, km };
	}
	return best;
}

function normalize(value: string): string {
	return value
		.toLowerCase()
		.replace(/[áéíóúüñ]/gu, (char) => 'aeiouun'['áéíóúüñ'.indexOf(char)] ?? char)
		.replace(/\s+/gu, ' ')
		.trim();
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
	const radius = 6371.0088;
	const rad = Math.PI / 180;
	const p1 = lat1 * rad;
	const p2 = lat2 * rad;
	const dp = (lat2 - lat1) * rad;
	const dl = (lon2 - lon1) * rad;
	const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
	return 2 * radius * Math.asin(Math.sqrt(Math.min(1, a)));
}

/** `estimateTransitFromHuancayo`: días de envío terrestre por Shalom desde Huancayo. */
export function estimateTransit(options: {
	department?: string;
	locality?: string;
	latitude?: number | null;
	longitude?: number | null;
}): string {
	const department = normalize(options.department ?? '');
	const locality = normalize(options.locality ?? '');
	const region = department !== '' ? department : (locality.split('·').pop() ?? '').trim();
	const { latitude, longitude } = options;
	const validCoordinates =
		latitude != null &&
		longitude != null &&
		latitude >= -20 &&
		latitude <= 0 &&
		longitude >= -82 &&
		longitude <= -68;
	const distanceKm = validCoordinates ? haversineKm(-12.065, -75.21, latitude, longitude) : null;
	if (
		region.includes('loreto') ||
		region.includes('madre de dios') ||
		region.includes('tumbes') ||
		(distanceKm !== null && distanceKm >= 1000)
	) {
		return 'Llega en 3 a 4 días';
	}
	if (
		region.includes('junin') ||
		region.includes('huancavelica') ||
		region.includes('pasco') ||
		region.includes('ayacucho')
	) {
		return 'Llega en 1 a 2 días';
	}
	if (region === 'lima' || region === 'callao' || locality.includes('lima') || locality.includes('callao')) {
		if (distanceKm !== null && distanceKm > 360) return 'Llega en 2 a 3 días';
		return 'Llega en 1 a 2 días';
	}
	return 'Llega en 2 a 3 días';
}

/** `_shortTransitLabel`: «Llega en 1 a 2 días» pasa a «1–2 días». */
export function shortTransit(full: string): string {
	const cleaned = full
		.replace(/^Llega en\s+/iu, '')
		.replaceAll(' a ', '–')
		.trim();
	return cleaned === '' ? '1–2 días' : cleaned;
}

const lowercaseWords = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'en', 'a']);
const abbreviations: Readonly<Record<string, string>> = {
	av: 'Av.',
	'av.': 'Av.',
	jr: 'Jr.',
	'jr.': 'Jr.',
	mz: 'Mz.',
	'mz.': 'Mz.',
	lt: 'Lt.',
	'lt.': 'Lt.',
	urb: 'Urb.',
	'urb.': 'Urb.',
	ref: 'Ref.',
	'ref.': 'Ref.',
	km: 'Km.',
	'km.': 'Km.',
	cdra: 'Cdra.',
	cdras: 'Cdras.',
};

/** `_formatTitleCase`: «JR. GRAU 270» pasa a «Jr. Grau 270». */
export function formatTitleCase(raw: string): string {
	const trimmed = raw.trim().replace(/\s+/gu, ' ');
	if (trimmed === '') return '';
	const words = trimmed.split(' ');
	const result: string[] = [];
	words.forEach((word, index) => {
		if (word === '-' || word === '·') {
			result.push(word);
			return;
		}
		const lower = word.toLowerCase();
		if (Object.hasOwn(abbreviations, lower)) {
			result.push(abbreviations[lower]!);
			return;
		}
		if (index > 0 && lowercaseWords.has(lower)) {
			result.push(lower);
			return;
		}
		const capital = (part: string): string => (part === '' ? '' : part[0]!.toUpperCase() + part.slice(1).toLowerCase());
		result.push(word.includes('-') ? word.split('-').map(capital).join('-') : capital(word));
	});
	return result.join(' ');
}

/** Opciones únicas y ordenadas del selector de departamento, provincia y distrito. */
export function sortedOptions(values: Iterable<string>): string[] {
	return [...new Set(values)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
