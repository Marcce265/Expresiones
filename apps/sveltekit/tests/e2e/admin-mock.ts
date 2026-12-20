import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';
import { businessDaysBetween, complaintDueKey, limaKey } from '../../src/lib/admin/complaint-days.ts';

/**
 * Supabase simulado para el panel: Auth (correo, TOTP), tablas de lectura, RPC de escritura y Storage.
 * Nada sale a la red real ni escribe en la base. Los datos salen del snapshot real (solo lectura).
 */
const snapshot = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8'));

export interface MockOptions {
	/** `false`: la cuenta inicia sesión pero no está en `admins`. */
	admin?: boolean;
	/** `true`: el usuario ya tiene un factor TOTP verificado. */
	hasFactor?: boolean;
	/** `true`: la sesión inicial ya es AAL2 (sin pedir código). */
	startAal2?: boolean;
	/** Error que devuelve `admin_save_catalog_family`. */
	saveError?: { code: string; message: string } | null;
	/** Sirve las fotos reales del bucket público (solo lectura) en vez de un PNG de relleno. */
	realImages?: boolean;
	/** Familias a ocultar del catálogo simulado (para probar vacíos). */
	families?: unknown[];
	/** Variantes, escalas y presentaciones propias (por omisión, las del catálogo de muestra). */
	variants?: unknown[];
	familyPriceTiers?: unknown[];
	presentations?: unknown[];
	/** `data` inicial de `site_settings` y `availability`. */
	settings?: Record<string, unknown>;
	availability?: Record<string, unknown>;
	/** Filas de `admin_audit_logs` y `commerce_event_counts`. */
	audit?: unknown[];
	counts?: unknown[];
	/** `true`: las actualizaciones de configuración no afectan filas (RLS las bloquea). */
	blockConfigWrites?: boolean;
	/** `true`: la lectura de `site_settings` o de `availability` falla. */
	settingsReadError?: boolean;
	availabilityReadError?: boolean;
	/** Filas de `complaints` (Libro de Reclamaciones); por omisión, ninguna. */
	complaints?: Record<string, unknown>[];
	/** `true`: guardar una respuesta falla (RLS la rechaza). */
	complaintWriteError?: boolean;
	/** `true`: las lecturas de auditoría y actividad fallan. */
	readError?: boolean;
}

export interface MockState {
	saves: Record<string, unknown>[];
	deletes: string[];
	reorders: string[][];
	uploads: { path: string; type: string; size: number; bytes: Buffer }[];
	logins: { email: string; password: string }[];
	verified: string[];
	enrolled: number;
	signOuts: number;
	passwordUpdates: number;
	/** Cuerpos de los PATCH a `site_settings` y `availability` (ninguno llega a la red real). */
	settingsWrites: { data: Record<string, unknown> }[];
	availabilityWrites: { data: Record<string, unknown> }[];
	/** Cuerpos de los PATCH a `complaints` (ninguno llega a la red real). */
	complaintWrites: { id: string; body: Record<string, unknown> }[];
}

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
export const userId = '11111111-2222-3333-4444-555555555555';
export const adminEmail = 'admin@example.test';

function jwt(aal: 'aal1' | 'aal2'): string {
	const now = Math.floor(Date.now() / 1000);
	return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
		sub: userId,
		aud: 'authenticated',
		role: 'authenticated',
		email: adminEmail,
		aal,
		amr: [{ method: aal === 'aal2' ? 'totp' : 'password', timestamp: now }],
		session_id: 'sess-1',
		exp: now + 3600,
		iat: now
	})}.${Buffer.from('firma-falsa-de-prueba-sin-valor').toString('base64url')}`;
}

const PINK_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
	'base64'
);
const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };

const json = (route: Route, body: unknown, status = 200) =>
	route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

export async function mockSupabase(page: Page, options: MockOptions = {}): Promise<MockState> {
	const { admin = true, hasFactor = true, startAal2 = false, saveError = null, realImages = false } = options;
	const state: MockState = { saves: [], deletes: [], reorders: [], uploads: [], logins: [], verified: [], enrolled: 0, signOuts: 0, passwordUpdates: 0, settingsWrites: [], availabilityWrites: [], complaintWrites: [] };
	let aal: 'aal1' | 'aal2' = startAal2 ? 'aal2' : 'aal1';
	let factorVerified = hasFactor;

	const user = () => ({
		id: userId,
		aud: 'authenticated',
		role: 'authenticated',
		email: adminEmail,
		app_metadata: {},
		user_metadata: {},
		created_at: '2026-01-01T00:00:00Z',
		factors: factorVerified ? [{ id: 'factor-1', factor_type: 'totp', status: 'verified', friendly_name: 'Expresiones', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }] : []
	});
	const session = () => ({ access_token: jwt(aal), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh-1', user: user() });

	if (startAal2) {
		await page.addInitScript((value) => {
			window.localStorage.setItem(`sb-${location.hostname === 'localhost' ? 'lxbylxsdiydmtnjwyjqt' : 'x'}-auth-token`, value);
		}, JSON.stringify(session()));
	}

	await page.route('**/auth/v1/**', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const path = url.pathname.replace(/^.*\/auth\/v1/, '');
		if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
		if (path === '/token' && url.searchParams.get('grant_type') === 'password') {
			const body = request.postDataJSON() as { email: string; password: string };
			state.logins.push(body);
			if (body.password === 'mala') return json(route, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
			return json(route, session());
		}
		if (path === '/token') return json(route, session());
		if (path === '/user' && request.method() === 'GET') return json(route, user());
		if (path === '/user' && request.method() === 'PUT') {
			state.passwordUpdates += 1;
			return json(route, user());
		}
		if (path === '/factors' && request.method() === 'POST') {
			state.enrolled += 1;
			return json(route, {
				id: 'factor-new',
				type: 'totp',
				friendly_name: 'Expresiones',
				totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" width="190" height="190"><rect width="190" height="190" fill="black"/></svg>', secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/Expresiones:admin?secret=JBSWY3DPEHPK3PXP' }
			});
		}
		if (/^\/factors\/[^/]+\/challenge$/.test(path)) return json(route, { id: 'challenge-1', type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
		if (/^\/factors\/[^/]+\/verify$/.test(path)) {
			const body = request.postDataJSON() as { code: string };
			state.verified.push(body.code);
			if (body.code !== '123456') return json(route, { code: 400, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' }, 400);
			aal = 'aal2';
			factorVerified = true;
			return json(route, session());
		}
		if (/^\/factors\/[^/]+$/.test(path) && request.method() === 'DELETE') return json(route, { id: path.split('/')[2] });
		if (path === '/logout') {
			state.signOuts += 1;
			return route.fulfill({ status: 204, headers: CORS });
		}
		return json(route, { msg: `ruta de Auth sin simular: ${path}` }, 404);
	});

	const families = (options.families ?? snapshot.families) as { id: string }[];
	const tables: Record<string, unknown[]> = {
		families,
		variants: options.variants ?? snapshot.variants,
		family_price_tiers: options.familyPriceTiers ?? snapshot.familyPriceTiers,
		variant_price_tiers: options.variants ? [] : snapshot.variantPriceTiers,
		family_presentations: options.presentations ?? snapshot.presentations,
		admins: admin ? [{ user_id: userId }] : [],
		site_settings: [],
		availability: [],
		admin_audit_logs: options.audit ?? defaultAudit(families),
		commerce_event_counts: options.counts ?? [],
		complaints: (options.complaints ?? []) as unknown[]
	};
	const config: Record<string, { data: Record<string, unknown>; updated_at: string; version: number }> = {
		site_settings: { data: options.settings ?? { texts: snapshot.settings.texts }, updated_at: '2026-12-16T10:00:00.000000+00:00', version: 1 },
		availability: { data: options.availability ?? snapshot.availability, updated_at: '2026-12-16T10:00:00.000000+00:00', version: 1 }
	};
	await page.route('**/rest/v1/**', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const path = url.pathname.replace(/^.*\/rest\/v1\//, '');
		if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
		if (path.startsWith('rpc/admin_save_catalog_family')) {
			const { payload } = request.postDataJSON() as { payload: Record<string, unknown> };
			state.saves.push(payload);
			if (saveError) return json(route, { code: saveError.code, message: saveError.message, details: null, hint: null }, saveError.code === '40001' ? 409 : saveError.code === '42501' ? 403 : 400);
			return json(route, [{ id: 'new-id', slug: payload.id, updated_at: '2026-12-16T20:00:00.000000+00:00' }]);
		}
		if (path.startsWith('rpc/admin_delete_catalog_family')) {
			state.deletes.push((request.postDataJSON() as { family_slug: string }).family_slug);
			return json(route, true);
		}
		if (path.startsWith('rpc/admin_reorder_families')) {
			const slugs = (request.postDataJSON() as { family_slugs: string[] }).family_slugs;
			state.reorders.push(slugs);
			return json(route, slugs.length);
		}
		const table = path.split('?')[0];
		if (request.method() === 'GET' && ((table === 'site_settings' && options.settingsReadError) || (table === 'availability' && options.availabilityReadError))) {
			return json(route, { code: '42501', message: 'permission denied for table', details: null, hint: null }, 403);
		}
		if ((table === 'site_settings' || table === 'availability') && request.method() === 'GET') {
			const row = config[table];
			return json(route, [{ id: 'public', data: row.data, updated_at: row.updated_at }]);
		}
		if ((table === 'site_settings' || table === 'availability') && request.method() === 'PATCH') {
			const row = config[table];
			const body = request.postDataJSON() as { data: Record<string, unknown> };
			(table === 'site_settings' ? state.settingsWrites : state.availabilityWrites).push(body);
			const expected = url.searchParams.get('updated_at');
			if (options.blockConfigWrites || (expected !== null && expected !== `eq.${row.updated_at}`)) return json(route, []);
			row.version += 1;
			row.data = body.data;
			row.updated_at = `2026-12-16T10:00:0${row.version}.000000+00:00`;
			return json(route, [{ data: row.data, updated_at: row.updated_at }]);
		}
		if (table === 'complaints' && request.method() === 'PATCH') {
			const body = request.postDataJSON() as Record<string, unknown>;
			const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
			state.complaintWrites.push({ id, body });
			if (options.complaintWriteError) return json(route, []);
			const row = (tables['complaints'] as Record<string, unknown>[]).find((item) => item['id'] === id);
			if (!row) return json(route, []);
			Object.assign(row, body);
			return json(route, [row]);
		}
		if (options.readError && (table === 'admin_audit_logs' || table === 'commerce_event_counts')) return json(route, { code: '42501', message: 'permission denied for table', details: null, hint: null }, 403);
		if (request.method() === 'GET' && table in tables) return json(route, tables[table]);
		// Las demás lecturas (snapshot público, metadatos) pasan tal cual: son de solo lectura.
		return route.fallback();
	});

	await page.route('**/storage/v1/**', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
		if (request.method() === 'GET' || request.method() === 'HEAD') {
			if (realImages) return route.fallback();
			return route.fulfill({ status: 200, contentType: 'image/png', headers: CORS, body: PINK_PNG });
		}
		const path = decodeURIComponent(url.pathname.replace(/^.*\/object\/catalog\//, ''));
		const body = request.postDataBuffer() ?? Buffer.alloc(0);
		const { type, bytes } = filePart(body, request.headers()['content-type'] ?? '');
		state.uploads.push({ path, type, size: bytes.length, bytes });
		return json(route, { Key: `catalog/${path}`, Id: 'obj-1' });
	});

	return state;
}

function defaultAudit(families: { id: string; name?: string }[]): unknown[] {
	const [first, second] = families as { id: string; name: string }[];
	const row = (id: number, at: string, table: string, rowId: string, before: unknown, after: unknown, action = 'update') => ({ id, occurred_at: at, actor_id: userId, table_name: table, row_id: rowId, action, before_data: before, after_data: after });
	return [
		row(6, '2026-12-16T01:34:00+00:00', 'families', first.id, { name: first.name, base_price: 3, description: 'A' }, { name: first.name, base_price: 4, description: 'B' }),
		row(5, '2026-12-16T01:34:00+00:00', 'variants', 'v1', { family_id: first.id, name: 'ROJO', sku: 'A' }, { family_id: first.id, name: 'ROJO', sku: 'B' }),
		row(4, '2026-12-16T01:33:00+00:00', 'families', second.id, { name: second.name, stock_status: 'in_stock' }, { name: second.name, stock_status: 'low_stock' }),
		{ ...row(3, '2026-12-15T22:10:00+00:00', 'site_settings', 'public', { data: { whatsappNumber: '51956744914' } }, { data: { whatsappNumber: '51999888777' } }), actor_id: 'otro-admin' },
		row(2, '2026-12-15T21:00:00+00:00', 'availability', 'public', { data: { deliveryWeekdays: { pickup: [3] } } }, { data: { deliveryWeekdays: { pickup: [3, 7] } } })
	];
}

/** Entra con la cuenta simulada: correo, contraseña y (si hace falta) código TOTP. */
export async function signIn(page: Page, code: string | null = '123456'): Promise<void> {
	await page.goto('/admin');
	await page.getByTestId('login-email').fill(adminEmail);
	await page.getByTestId('login-password').fill('clave-de-prueba-123');
	await page.getByRole('button', { name: 'Ingresar' }).click();
	if (code !== null) {
		await page.getByTestId('totp-code').fill(code);
		await page.getByRole('button', { name: /Ingresar|Activar y entrar/ }).click();
	}
}

/** Ancho y alto del WebP (lossy `VP8 `, `VP8L` o `VP8X`). */
export function webpSize(bytes: Buffer): { width: number; height: number } {
	if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') throw new Error('no es WebP');
	const chunk = bytes.toString('ascii', 12, 16);
	if (chunk === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
	if (chunk === 'VP8X') return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
	if (chunk === 'VP8L') {
		const bits = bytes.readUInt32LE(21);
		return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
	}
	throw new Error(`fragmento WebP desconocido: ${chunk}`);
}

/** Archivo y tipo del cuerpo `multipart/form-data` que envía supabase-js al subir a Storage. */
function filePart(body: Buffer, contentType: string): { type: string; bytes: Buffer } {
	const boundary = /boundary=(.+)$/.exec(contentType)?.[1];
	if (!boundary) return { type: contentType, bytes: body };
	const marker = Buffer.from(`--${boundary}`);
	let start = body.indexOf(marker);
	while (start >= 0) {
		const headerEnd = body.indexOf('\r\n\r\n', start);
		const header = body.toString('latin1', start, headerEnd);
		if (/filename=/.test(header)) {
			const next = body.indexOf(marker, headerEnd);
			const type = /Content-Type:\s*([^\r\n]+)/i.exec(header)?.[1] ?? '';
			return { type, bytes: body.subarray(headerEnd + 4, next - 2) };
		}
		start = body.indexOf(marker, start + marker.length);
	}
	return { type: contentType, bytes: body };
}

/** Pantallas técnicas que ya no están en el menú (diseño aprobado): se abren con su dirección. */
const hiddenScreens = { 'Entrega y formulario': '#formulario', Auditoría: '#auditoria', 'Contenido de la web': '#contenido' } as const;

/** Abre una opción del menú rápido ☰ (Portada, Actividad, Reclamos o Salir). */
export async function quickMenu(page: Page, name: 'Portada' | 'Actividad' | 'Reclamos' | 'Salir') {
	await page.locator('.menu-button').click();
	await page.getByTestId('admin-menu').getByRole('button', { name: name === 'Reclamos' ? /^Reclamos/ : name, exact: name !== 'Reclamos' }).click();
}

export async function navigateAdmin(page: Page, name: 'Entrega y formulario' | 'Entregas' | 'Auditoría' | 'Contenido de la web' | 'Actividad') {
	if (name === 'Actividad') return quickMenu(page, 'Actividad');
	if (name === 'Entregas') return page.locator('.dock-nav button[aria-label="Entregas"]').click();
	await page.evaluate((hash) => (location.hash = hash), hiddenScreens[name]);
}

/** Cuenta: sin menú visible para la dueña; se abre con `#contrasena` y `#cerrar-sesion`. */
export async function accountAction(page: Page, name: 'Cambiar contraseña' | 'Cerrar sesión') {
	await page.evaluate((hash) => (location.hash = hash), name === 'Cambiar contraseña' ? '#contrasena' : '#cerrar-sesion');
}

/** Abre la Portada desde el menú rápido. */
export async function openCover(page: Page) {
	await quickMenu(page, 'Portada');
}

/**
 * Hojas de ejemplo, claramente ficticias, con fechas relativas a hoy para que los avisos de plazo
 * (rosa y rojo) se vean siempre: una vencida, una por vencer, una con tiempo y una ya respondida.
 */
export function demoComplaints(now: Date = new Date()): Record<string, unknown>[] {
	const at = (key: string) => `${key}T15:00:00+00:00`;
	/** Día de Lima en que se recibió una hoja a la que le quedan `left` días hábiles de plazo. */
	const createdFor = (left: number) => {
		const today = limaKey(now);
		for (let back = 1; back < 90; back += 1) {
			const candidate = limaKey(new Date(now.getTime() - back * 86_400_000));
			const due = complaintDueKey(candidate);
			if (due >= today && businessDaysBetween(today, due) === left) return candidate;
		}
		return today;
	};
	const base = {
		doc_type: 'DNI',
		address: 'Calle Ejemplo 123, Lima (dato de ejemplo)',
		is_minor: false,
		guardian_name: null,
		good_type: 'producto',
		status: 'pendiente',
		response: null,
		responded_at: null
	};
	return [
		{ ...base, id: 'demo-0001', code: 'LR-2026-000003', created_at: at(createdFor(2)), kind: 'reclamo', consumer_name: 'Cliente de Ejemplo Uno', doc_number: '00000001', phone: '900000001', email: 'ejemplo1@example.test', amount: 25, good_description: 'Pedido de ejemplo (no es real)', detail: 'Texto de ejemplo: el ramo llegó con una flor aplastada.', request: 'Texto de ejemplo: que me cambien el ramo.' },
		{ ...base, id: 'demo-0002', code: 'LR-2026-000002', created_at: at('2026-11-02'), kind: 'queja', consumer_name: 'Cliente de Ejemplo Dos', doc_number: '00000002', phone: '900000002', email: 'ejemplo2@example.test', amount: null, good_type: 'servicio', good_description: 'Atención de ejemplo (no es real)', detail: 'Texto de ejemplo: tardaron en contestar mi mensaje.', request: 'Texto de ejemplo: que me contesten más rápido.' },
		{ ...base, id: 'demo-0003', code: 'LR-2026-000001', created_at: at('2026-10-01'), kind: 'reclamo', consumer_name: 'Cliente de Ejemplo Tres', doc_number: '00000003', phone: '900000003', email: 'ejemplo3@example.test', amount: 12.5, good_description: 'Pedido de ejemplo (no es real)', detail: 'Texto de ejemplo: el color no era el que pedí.', request: 'Texto de ejemplo: devolución del dinero.', status: 'respondido', response: 'Texto de ejemplo: ya enviamos su respuesta por correo.', responded_at: at('2026-10-10') }
	];
}
