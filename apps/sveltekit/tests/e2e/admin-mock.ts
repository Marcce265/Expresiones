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
	/** Filas de `quotes` (cotizaciones verificadas); por omisión, ninguna. */
	quotes?: Record<string, unknown>[];
	/** `true`: cambiar el estado de una cotización falla (RLS lo rechaza). */
	quoteWriteError?: boolean;
	/** `true`: la lectura de `quotes` falla. */
	quoteReadError?: boolean;
	/** Filas de `categories`; por omisión, las cinco de la tienda real (`defaultCategories`). */
	categories?: Record<string, unknown>[];
	/** `true`: crear, cambiar o borrar una categoría falla (RLS lo rechaza). */
	categoryWriteError?: boolean;
}

/** Las cinco categorías reales de la tienda (la base de producción ya las tiene tras la migración 202612200007). */
export function defaultCategories(): Record<string, unknown>[] {
	const row = (id: string, slug: string, name: string, kind: string, sort_order: number) => ({ id, slug, name, kind, description: '', active: true, sort_order, cover_path: null, updated_at: '2026-12-20T10:00:00.000000+00:00' });
	return [
		row('8ee64c1b-17d7-4d46-b968-aa6d36dacdd4', 'materials', 'Materiales', 'material', 10),
		row('11111111-aaaa-4aaa-8aaa-000000000012', 'korean_paper', 'Papel Coreano', 'material', 12),
		row('11111111-aaaa-4aaa-8aaa-000000000014', 'crowns', 'Coronas', 'material', 14),
		row('c60ab204-74b4-451c-ae25-3ee71b86037c', 'bouquets', 'Ramos', 'bouquet', 20),
		row('346a1143-6367-4aa7-85cc-528a7a37e71f', 'personalized_gifts', 'Regalos personalizados', 'gift', 30)
	];
}

/** Familias con su `category_id` según la regla de la migración (módulo Papel Coreano o Coronas; el resto, Materiales). */
export function withCategoryIds(families: Record<string, unknown>[], categories: Record<string, unknown>[]): Record<string, unknown>[] {
	const idOf = (slug: string) => categories.find((item) => item['slug'] === slug)?.['id'];
	return families.map((family) => {
		const attributes = (family['attributes'] ?? {}) as Record<string, unknown>;
		const module = String(attributes['module'] ?? attributes['catalogGroup'] ?? '').toLowerCase();
		const slug = /papel_coreano|korean_paper|^papel coreano$/.test(module) ? 'korean_paper' : /corona|crown/.test(module) ? 'crowns' : null;
		const current = categories.find((item) => item['id'] === family['category_id']);
		const next = slug ? idOf(slug) : current ? family['category_id'] : idOf('materials');
		return { ...family, category_id: next ?? family['category_id'] };
	});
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
	/** Cuerpos de los PATCH a `quotes` (ninguno llega a la red real). */
	quoteWrites: { id: string; body: Record<string, unknown> }[];
	/** Escrituras en `categories` (ninguna llega a la red real): operación, cuerpo y fila afectada. */
	categoryWrites: { op: 'insert' | 'update' | 'delete'; id: string; body: Record<string, unknown> | null }[];
	/** Consultas GET a `quotes` (parámetros de la URL), para comprobar filtros y páginas. */
	quoteReads: string[];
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
	const state: MockState = { saves: [], deletes: [], reorders: [], uploads: [], logins: [], verified: [], enrolled: 0, signOuts: 0, passwordUpdates: 0, settingsWrites: [], availabilityWrites: [], complaintWrites: [], quoteWrites: [], categoryWrites: [], quoteReads: [] };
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
			window.localStorage.setItem(`sb-${['localhost', 'expresiones-eternas.pages.dev'].includes(location.hostname) ? 'lxbylxsdiydmtnjwyjqt' : 'x'}-auth-token`, value);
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

	const categories = (options.categories ?? defaultCategories()) as Record<string, unknown>[];
	const families = withCategoryIds((options.families ?? snapshot.families) as Record<string, unknown>[], categories) as unknown as { id: string }[];
	const tables: Record<string, unknown[]> = {
		categories,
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
		complaints: (options.complaints ?? []) as unknown[],
		quotes: (options.quotes ?? []) as unknown[]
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
		if (table === 'categories' && request.method() !== 'GET') {
			const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
			const rows = tables['categories'] as Record<string, unknown>[];
			const op = request.method() === 'POST' ? 'insert' : request.method() === 'PATCH' ? 'update' : 'delete';
			const body = op === 'delete' ? null : (request.postDataJSON() as Record<string, unknown>);
			state.categoryWrites.push({ op, id, body });
			if (options.categoryWriteError) return json(route, []);
			if (op === 'insert') {
				if (rows.some((item) => item['slug'] === body?.['slug'])) return json(route, { code: '23505', message: 'duplicate key value violates unique constraint "categories_slug_key"', details: null, hint: null }, 409);
				const row = { id: `22222222-bbbb-4bbb-8bbb-${String(rows.length + 100).padStart(12, '0')}`, cover_path: null, updated_at: '2026-12-20T11:00:00.000000+00:00', ...body };
				rows.push(row);
				return json(route, [row], 201);
			}
			const row = rows.find((item) => item['id'] === id);
			if (!row) return json(route, []);
			if (op === 'update') {
				Object.assign(row, body, { updated_at: '2026-12-20T12:00:00.000000+00:00' });
				return json(route, [row]);
			}
			if ((tables['families'] as Record<string, unknown>[]).some((family) => family['category_id'] === id)) {
				return json(route, { code: '23503', message: 'update or delete on table "categories" violates foreign key constraint "families_category_id_fkey" on table "families"', details: null, hint: null }, 409);
			}
			rows.splice(rows.indexOf(row), 1);
			return json(route, [{ id }]);
		}
		if (table === 'quotes' && request.method() === 'GET') {
			state.quoteReads.push(url.search);
			if (options.quoteReadError) return json(route, { code: '42501', message: 'permission denied for table', details: null, hint: null }, 403);
			return json(route, selectQuotes(tables['quotes'] as Record<string, unknown>[], url.searchParams));
		}
		if (table === 'quotes' && request.method() === 'PATCH') {
			const body = request.postDataJSON() as Record<string, unknown>;
			const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
			state.quoteWrites.push({ id, body });
			if (options.quoteWriteError) return json(route, []);
			const row = (tables['quotes'] as Record<string, unknown>[]).find((item) => item['id'] === id);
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

/** Como PostgREST: filtros `col=eq.valor`, `select=`, `order=created_at.desc`, `offset` y `limit`. */
export function selectQuotes(rows: Record<string, unknown>[], params: URLSearchParams): unknown[] {
	let list = [...rows];
	for (const column of ['status', 'code', 'id']) {
		const value = params.get(column);
		if (value?.startsWith('eq.')) list = list.filter((row) => row[column] === value.slice(3));
	}
	list.sort((a, b) => Date.parse(String(b['created_at'])) - Date.parse(String(a['created_at'])));
	const offset = Number(params.get('offset') ?? 0);
	const limit = params.has('limit') ? Number(params.get('limit')) : list.length;
	list = list.slice(offset, offset + limit);
	return params.get('select') === 'status' ? list.map((row) => ({ status: row['status'] })) : list;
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
export async function quickMenu(page: Page, name: 'Categorías' | 'Portada' | 'Actividad' | 'Reclamos' | 'Salir') {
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

/** Ruta de foto real del catálogo (de `tests/fixtures/snapshot-real.json`) para las cotizaciones de ejemplo. */
const photos = {
	limpiaVerde: ['products/limpiapipas-premium-8mm/variants/thumbnails/1793751481979000-whatsapp-image-2026-11-03-at-15-35-39-3.jpg', 'products/limpiapipas-premium-8mm/variants/1793751481979000-whatsapp-image-2026-11-03-at-15-35-39-3.jpg'],
	limpiaPasto: ['products/limpiapipas-premium-8mm/variants/thumbnails/1793751497924000-whatsapp-image-2026-11-03-at-15-35-40-1.jpg', 'products/limpiapipas-premium-8mm/variants/1793751497924000-whatsapp-image-2026-11-03-at-15-35-40-1.jpg'],
	limpiaAgua: ['products/limpiapipas-premium-8mm/variants/thumbnails/1796272339885000-whatsapp-image-2026-11-03-at-15-35-36.webp', 'products/limpiapipas-premium-8mm/variants/1796272339885000-whatsapp-image-2026-11-03-at-15-35-36.webp'],
	satin01: ['products/cinta-satinada-100m/variants/optimized/20261111224100-satin-01_thumb480.webp', 'products/cinta-satinada-100m/variants/optimized/20261111224100-satin-01.webp'],
	satin02: ['products/cinta-satinada-100m/variants/optimized/20261111224100-satin-02_thumb480.webp', 'products/cinta-satinada-100m/variants/optimized/20261111224100-satin-02.webp'],
	perlaDorado: ['images/a2643ef755521523c7e8dccb2b5bda1826e2f47af1d29a91abc871764832db93/thumb.webp', 'images/a2643ef755521523c7e8dccb2b5bda1826e2f47af1d29a91abc871764832db93/detail.webp'],
	perlaBlanco: ['images/379db5dc7d812d2a88b17b62b73d0916b45aaea24bed546d14b0843f3b268765/thumb.webp', 'images/379db5dc7d812d2a88b17b62b73d0916b45aaea24bed546d14b0843f3b268765/detail.webp'],
	tulBlanco: ['images/467593ae62255ca00167f82b045d1abcf281bc4ae48e6385327abccbff4cd473/thumb.webp', 'images/467593ae62255ca00167f82b045d1abcf281bc4ae48e6385327abccbff4cd473/detail.webp'],
	tulRosa: ['images/e3b3cba0db0137205acd231415c5616edc524f5df2648dab409360b2328847fe/thumb.webp', 'images/e3b3cba0db0137205acd231415c5616edc524f5df2648dab409360b2328847fe/detail.webp'],
	papelBlanco: ['images/48b183e509206ca88d24cc23e2ed4ba6eefbf98cb223c0a473a070c2bb214121/thumb.webp', 'images/48b183e509206ca88d24cc23e2ed4ba6eefbf98cb223c0a473a070c2bb214121/detail.webp'],
	papelRojo: ['images/f2253394427c78274d70086ec265a60d476fce312be338e6c87ba8e2988ce644/thumb.webp', 'images/f2253394427c78274d70086ec265a60d476fce312be338e6c87ba8e2988ce644/detail.webp'],
	coronaPlata: ['products/corona-perlada-plateada/thumbnails/1794374676962000-source-d0725642-573c-4b0b-9a96-f280da14698a.webp', 'products/corona-perlada-plateada/1794374676962000-source-d0725642-573c-4b0b-9a96-f280da14698a.webp'],
	tarjetero: ['products/tarjetero-acrilico/thumbnails/1794374737993000-source-581308ce-8c15-4980-949c-659e8dc73cfb.webp', 'products/tarjetero-acrilico/1794374737993000-source-581308ce-8c15-4980-949c-659e8dc73cfb.webp'],
	ganchos: ['products/ganchos-para-foto/thumbnails/1794374758262000-source-804a2255-9753-45fc-b696-2c7f0c2fb727.webp', 'products/ganchos-para-foto/1794374758262000-source-804a2255-9753-45fc-b696-2c7f0c2fb727.webp']
} as const;

interface DemoLine {
	family: [slug: string, name: string, sku: string | null];
	variant?: [slug: string, name: string, sku: string, hex?: string];
	photo: readonly [string, string];
	unit: string;
	quantity: number;
	unitCents: number;
	tier?: string;
	presentation?: string;
	custom?: string;
	reference?: boolean;
}

function demoItem(line: DemoLine) {
	return {
		line: { productId: line.family[0], variantId: line.variant?.[0] ?? null },
		quantity: line.quantity,
		customization: line.custom ?? null,
		family_slug: line.family[0],
		family_name: line.family[1],
		family_sku: line.family[2],
		variant_slug: line.variant?.[0] ?? null,
		variant_name: line.variant?.[1] ?? null,
		variant_sku: line.variant?.[2] ?? null,
		color_hex: line.variant?.[3] ?? null,
		unit_label: line.unit,
		presentation_label: line.presentation ?? null,
		thumb_path: line.photo[0],
		detail_path: line.photo[1],
		price_is_reference: line.reference ?? false,
		unit_price_cents: line.unitCents,
		total_cents: line.unitCents * line.quantity,
		tier_label: line.tier ?? null,
		tier_quantity: line.tier ? line.quantity : null
	};
}

/**
 * Cotizaciones de ejemplo (ficticias; clientes inventados, fotos reales del catálogo) con fechas
 * relativas a hoy: una pendiente de hace 2 horas, una de ayer 18:40 con perlas por Shalom,
 * una con 7 productos, una entregada y una cancelada.
 */
export function demoQuotes(now: Date = new Date()): Record<string, unknown>[] {
	const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
	const yesterday1840 = () => {
		const [y, m, d] = limaKey(new Date(now.getTime() - 86_400_000)).split('-').map(Number);
		return new Date(Date.UTC(y, m - 1, d, 23, 40)).toISOString();
	};
	const limpia = { family: ['limpiapipas-premium-8mm', 'LIMPIAPIPAS PREMIUM', 'XS'] as [string, string, string] };
	const satin = { family: ['cinta-satinada-100m', 'CINTA SATINADA 100 M', null] as [string, string, null] };
	const perlas = { family: ['perlas-decorativas', 'PERLAS DECORATIVAS', null] as [string, string, null] };
	const tul = { family: ['tul-con-perlas', 'TUL CON PERLAS', null] as [string, string, null] };
	const papel = { family: ['papel-leche-cortado', 'PAPEL LECHE CORTADO', null] as [string, string, null] };
	const pickup = (date: string, slot: string, note?: string) => ({ method: 'pickup', desiredDate: date, pickupSlot: slot, ...(note ? { note } : {}) });
	const day = (offset: number) => limaKey(new Date(now.getTime() + offset * 86_400_000));
	const build = (id: string, code: string, createdAt: string, status: string, customer: Record<string, unknown>, delivery: Record<string, unknown>, lines: DemoLine[], extra: Record<string, unknown> = {}) => {
		const items = lines.map(demoItem);
		const subtotal = items.reduce((sum, item) => sum + item.total_cents, 0);
		const shipping = delivery['method'] === 'shalom' ? 500 : 0;
		return { id, code, created_at: createdAt, status, status_note: null, status_changed_at: null, customer, delivery, items, subtotal_cents: subtotal, shipping_cents: shipping, total_cents: subtotal + shipping, catalog_version: 42, ...extra };
	};
	return [
		build('quote-0001', 'COT-K7M2-9QXA', hoursAgo(2), 'pendiente', { name: 'Rosa de Ejemplo Quispe', phone: '900000011', fields: { 'Para qué lo necesita': 'Ramos para San Valentín (dato de ejemplo)' } }, pickup(day(2), '10:00 a 12:00'), [
			{ ...limpia, variant: ['verde-militar', 'VERDE MILITAR', 'XS-1', '#4b5320'], photo: photos.limpiaVerde, unit: 'PAQUETE', quantity: 12, unitCents: 450, tier: 'DESDE 12' },
			{ ...limpia, variant: ['verde-pasto', 'VERDE PASTO', 'XS-6', '#7cb342'], photo: photos.limpiaPasto, unit: 'PAQUETE', quantity: 12, unitCents: 450, tier: 'DESDE 12' },
			{ ...satin, variant: ['satin-02', 'N.º 02 · CREMA', 'SAT-02', '#f3e5c8'], photo: photos.satin02, unit: 'ROLLO', quantity: 2, unitCents: 2900 }
		]),
		build('quote-0002', 'COT-P4RT-HW83', yesterday1840(), 'pendiente', { name: 'Lucía de Ejemplo Mamani', phone: '900000022', dni: '00000022' }, { method: 'shalom', destination: 'Arequipa, Arequipa', desiredDate: day(5), note: 'Por favor, que no vayan sueltas (dato de ejemplo).', agency: { id: 'ag-demo-1', name: 'SHALOM AREQUIPA – AV. EJEMPLO', locality: 'Cercado, Arequipa', address: 'Av. Ejemplo 123, Cercado', lat: -16.4, lng: -71.53 } }, [
			{ ...perlas, variant: ['catalogo-128', 'DORADO', 'CAT-128', '#d4af37'], photo: photos.perlaDorado, unit: 'PAQUETE', presentation: 'PAQUETE (100 UNIDADES)', quantity: 3, unitCents: 300 },
			{ ...perlas, variant: ['catalogo-129', 'BLANCO', 'CAT-129', '#fafafa'], photo: photos.perlaBlanco, unit: 'PAQUETE', presentation: 'PAQUETE (100 UNIDADES)', quantity: 2, unitCents: 300 }
		]),
		build('quote-0003', 'COT-D9SE-N2VB', hoursAgo(75), 'confirmada', { name: 'Taller Flores de Ejemplo', phone: '900000033', dni: '00000033', fields: { Correo: 'taller@example.test' } }, pickup(day(1), '15:00 a 17:00', 'Pasaré con una caja grande (dato de ejemplo).'), [
			{ ...limpia, variant: ['verde-agua', 'VERDE AGUA', 'XS-7'], photo: photos.limpiaAgua, unit: 'PAQUETE', quantity: 24, unitCents: 420, tier: 'DOCENA' },
			{ ...satin, variant: ['satin-01', 'N.°1 BLANCO', 'SAT-01', '#ffffff'], photo: photos.satin01, unit: 'ROLLO', quantity: 6, unitCents: 2700, tier: 'DESDE 6' },
			{ ...tul, variant: ['catalogo-077', 'BLANCO', 'CAT-077', '#ffffff'], photo: photos.tulBlanco, unit: 'UNIDAD', quantity: 10, unitCents: 800 },
			{ ...tul, variant: ['catalogo-078', 'ROSA BEBÉ', 'CAT-078', '#f4c2c2'], photo: photos.tulRosa, unit: 'UNIDAD', quantity: 10, unitCents: 800 },
			{ ...papel, variant: ['catalogo-087', 'BLANCO', 'CAT-087'], photo: photos.papelBlanco, unit: 'PAQUETE', quantity: 5, unitCents: 800 },
			{ ...papel, variant: ['catalogo-088', 'ROJO', 'CAT-088', '#c62828'], photo: photos.papelRojo, unit: 'PAQUETE', quantity: 5, unitCents: 800 },
			{ family: ['corona-perlada-plateada', 'CORONA 5CM PLATEADA', 'CAT-065'], photo: photos.coronaPlata, unit: 'UNIDAD', quantity: 8, unitCents: 500, custom: 'Con una perla en el centro (dato de ejemplo)' },
			{ family: ['tarjetero-acrilico', 'TARJETERO ACRÍLICO', 'CAT-084'], photo: photos.tarjetero, unit: 'PAQUETE', quantity: 2, unitCents: 1200 }
		], { status_note: 'Pagó el adelanto (dato de ejemplo).', status_changed_at: hoursAgo(70) }),
		build('quote-0004', 'COT-W6YC-3JFG', hoursAgo(240), 'entregada', { name: 'Carmen de Ejemplo Rojas', phone: '900000044' }, pickup(day(-8), '10:00 a 12:00'), [
			{ family: ['ganchos-para-foto', 'GANCHOS PARA FOTO', 'CAT-086'], photo: photos.ganchos, unit: 'PAQUETE', quantity: 4, unitCents: 1200 }
		], { status_changed_at: hoursAgo(200) }),
		build('quote-0005', 'COT-T8ZU-5BHK', hoursAgo(120), 'cancelada', { name: 'Pedro de Ejemplo Silva', phone: '900000055' }, pickup(day(-3), '15:00 a 17:00'), [
			{ ...satin, variant: ['satin-01', 'N.°1 BLANCO', 'SAT-01', '#ffffff'], photo: photos.satin01, unit: 'ROLLO', quantity: 1, unitCents: 2900 }
		], { status_note: 'El cliente ya no lo necesita (dato de ejemplo).', status_changed_at: hoursAgo(110) })
	];
}

/** Editor de pestañas: fuera de la vista, solo se abre con el enlace del desarrollador `#edicion-completa`. */
export async function openFullEditor(page: Page, name: string | RegExp | null): Promise<void> {
	await page.evaluate(() => (location.hash = '#edicion-completa'));
	await page.waitForFunction(() => location.hash === '');
	if (name === null) await page.getByTestId('admin-add').first().click();
	else await page.getByRole('button', { name: typeof name === 'string' ? `Editar ${name}` : name }).first().click();
	await page.getByTestId('ficha').waitFor();
	const more = page.getByTestId('ficha-more');
	if (!(await more.evaluate((node) => (node as HTMLDetailsElement).open))) await more.locator('summary').click();
	await page.getByTestId('ficha-full').click();
	await page.getByTestId('product-editor').waitFor();
}
