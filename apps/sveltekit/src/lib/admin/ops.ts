import type { DbError, DbResult } from './data.ts';
import { humanError } from './errors.ts';

/**
 * Lecturas y escrituras de la fase 2 (configuración, entrega, auditoría y actividad).
 * Subconjunto de `SupabaseClient` para poder simularlo en pruebas.
 */
export interface OpsQuery extends PromiseLike<DbResult<unknown[]>> {
	eq(column: string, value: unknown): OpsQuery;
	lt(column: string, value: unknown): OpsQuery;
	gte(column: string, value: unknown): OpsQuery;
	order(column: string, options?: { ascending?: boolean }): OpsQuery;
	limit(count: number): OpsQuery;
	range(from: number, to: number): OpsQuery;
}
export interface OpsUpdate {
	eq(column: string, value: unknown): OpsUpdate;
	select(columns: string): PromiseLike<DbResult<unknown[]>>;
}
export interface OpsDb {
	from(table: string): {
		select(columns: string): OpsQuery;
		update(values: Record<string, unknown>): OpsUpdate;
	};
}

export type SingletonTable = 'site_settings' | 'availability';

/** Fila única (`id = 'public'`) de `site_settings` o `availability`. */
export interface SingletonRow {
	data: Record<string, unknown>;
	updatedAt: string | null;
}

export class OpsError extends Error {
	constructor(
		message: string,
		readonly kind: 'conflict' | 'forbidden' | 'other',
		/** `40001` en los conflictos de versión, para que `errorKind` y la pantalla los reconozcan. */
		readonly code: string = kind === 'conflict' ? '40001' : ''
	) {
		super(message);
	}
}

export const settingsConflictMessage = 'Otro administrador modificó esta configuración. Recarga antes de guardar.';
export const forbiddenMessage = 'No se pudo guardar: se requiere una cuenta administradora con MFA verificado.';

function record(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Mensaje en español claro: nunca incluye el nombre de la tabla ni el texto del servidor. */
function fail(action: string, error: DbError): never {
	throw new OpsError(humanError(error, action), error.code === '42501' ? 'forbidden' : 'other', error.code ?? '');
}

export async function loadSingleton(db: OpsDb, table: SingletonTable): Promise<SingletonRow> {
	const { data, error } = await db.from(table).select('data, updated_at').eq('id', 'public');
	if (error) fail('leer la configuración', error);
	const row = record((data ?? [])[0]);
	return { data: record(row['data']), updatedAt: typeof row['updated_at'] === 'string' ? row['updated_at'] : null };
}

/**
 * Lee la fila vigente, aplica `mutate` y la guarda solo si nadie la cambió entretanto (`updated_at`).
 * `expectedUpdatedAt` es la versión con la que el administrador abrió el formulario: si la fila ya
 * cambió, se avisa en vez de pisar el trabajo de otro. La escritura exige RLS (administrador AAL2):
 * si no actualiza ninguna fila se distingue «alguien la cambió» de «sin permiso».
 */
export async function patchSingleton(
	db: OpsDb,
	table: SingletonTable,
	mutate: (data: Record<string, unknown>) => Record<string, unknown>,
	expectedUpdatedAt?: string | null
): Promise<SingletonRow> {
	const current = await loadSingleton(db, table);
	if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== current.updatedAt) {
		throw new OpsError(settingsConflictMessage, 'conflict');
	}
	const next = mutate(structuredClone(current.data));
	let query = db.from(table).update({ data: next }).eq('id', 'public');
	if (current.updatedAt !== null) query = query.eq('updated_at', current.updatedAt);
	const { data, error } = await query.select('data, updated_at');
	if (error) fail('guardar la configuración', error);
	const saved = record((data ?? [])[0]);
	if (Object.keys(saved).length === 0) {
		const again = await loadSingleton(db, table);
		if (again.updatedAt !== current.updatedAt) throw new OpsError(settingsConflictMessage, 'conflict');
		throw new OpsError(forbiddenMessage, 'forbidden');
	}
	return { data: record(saved['data']), updatedAt: typeof saved['updated_at'] === 'string' ? saved['updated_at'] : null };
}

/** Lee todas las páginas de una consulta (PostgREST devuelve como máximo ~1000 filas por llamada). */
export async function fetchAll(build: () => OpsQuery, pageSize = 500): Promise<unknown[]> {
	if (!Number.isInteger(pageSize) || pageSize < 1) throw new RangeError('Tamaño de página inválido');
	const all: unknown[] = [];
	let previousFirstId: unknown;
	for (let page = 0; ; page += 1) {
		const { data, error } = await build().range(page * pageSize, page * pageSize + pageSize - 1);
		if (error) throw new OpsError(error.message, error.code === '42501' ? 'forbidden' : 'other', error.code);
		const rows = data ?? [];
		// Si el servicio ignora el rango, no repetir indefinidamente la misma página.
		const firstId = record(rows[0])['id'];
		if (page > 0 && rows.length && firstId === previousFirstId) {
			throw new OpsError('No se pudo continuar la lectura. Vuelve a intentarlo.', 'other');
		}
		previousFirstId = firstId;
		all.push(...rows);
		if (rows.length < pageSize) break;
	}
	return all;
}
