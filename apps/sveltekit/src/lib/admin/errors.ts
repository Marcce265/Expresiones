/**
 * Mensajes de error en español claro para la dueña de la tienda.
 * Nunca muestra nombres de tablas, códigos SQL ni textos en inglés del servidor;
 * el detalle técnico va aparte (`technicalDetail`) para quien dé soporte.
 */
export interface ErrorLike {
	message?: unknown;
	code?: unknown;
	status?: unknown;
	name?: unknown;
}

function fields(caught: unknown): { message: string; code: string; status: number | null; name: string } {
	if (caught === null || caught === undefined) return { message: '', code: '', status: null, name: '' };
	if (typeof caught === 'string') return { message: caught, code: '', status: null, name: '' };
	const value = caught as ErrorLike;
	const status = typeof value.status === 'number' ? value.status : Number(value.status);
	return {
		message: typeof value.message === 'string' ? value.message : String(caught),
		code: value.code === undefined || value.code === null ? '' : String(value.code),
		status: Number.isFinite(status) && status > 0 ? status : null,
		name: typeof value.name === 'string' ? value.name : ''
	};
}

export type ErrorKind =
	| 'network'
	| 'timeout'
	| 'permission'
	| 'session'
	| 'conflict'
	| 'duplicate'
	| 'rate'
	| 'server'
	| 'unknown';

export function errorKind(caught: unknown): ErrorKind {
	const { message, code, status, name } = fields(caught);
	// Errores ya clasificados por `ops.ts` (`OpsError.kind`).
	const known = (caught as { kind?: unknown } | null)?.kind;
	if (known === 'forbidden') return 'permission';
	if (known === 'conflict') return 'conflict';
	const text = message.toLowerCase();
	if (name === 'AbortError' || name === 'TimeoutError' || /timed? ?out|tiempo de espera/.test(text))
		return 'timeout';
	if (
		/failed to fetch|networkerror|network request failed|load failed|err_internet|fetch failed|sin conexión/.test(
			text
		) ||
		(name === 'TypeError' && /fetch/.test(text)) ||
		name === 'AuthRetryableFetchError'
	)
		return 'network';
	if (code === '40001' || /conflict|revision|revisión|cambió mientras|otra persona/.test(text))
		return 'conflict';
	if (code === '23505' || /duplicate key|ya existe/.test(text)) return 'duplicate';
	if (status === 429 || /too many|rate limit|demasiados intentos/.test(text)) return 'rate';
	if (
		status === 401 ||
		/jwt expired|invalid jwt|session.*(missing|expired)|refresh token|not authenticated/.test(text)
	)
		return 'session';
	if (code === '42501' || status === 403 || /permission denied|row-level security|not allowed/.test(text))
		return 'permission';
	if ((status !== null && status >= 500) || /internal server error|bad gateway|service unavailable/.test(text))
		return 'server';
	return 'unknown';
}

/** Frase principal del error. `action` completa la frase: «No se pudo {action}.» */
export function humanError(caught: unknown, action = 'completar la acción'): string {
	// Concordancia: «No se pudieron leer las métricas» / «No se pudo guardar el orden».
	if (/^\S+ (los|las) /.test(action)) return humanErrorText(caught, action).replace(/^No se pudo /, 'No se pudieron ');
	return humanErrorText(caught, action);
}

function humanErrorText(caught: unknown, action: string): string {
	switch (errorKind(caught)) {
		case 'network':
			return `No se pudo ${action}: no hay conexión a internet. Revisa tu conexión y vuelve a intentarlo.`;
		case 'timeout':
			return `No se pudo ${action}: el servidor tardó demasiado en responder. Vuelve a intentarlo.`;
		case 'permission':
			return `No se pudo ${action}: tu cuenta no tiene permiso para hacerlo. Si debería tenerlo, cierra sesión y vuelve a entrar.`;
		case 'session':
			return `No se pudo ${action}: tu sesión terminó. Vuelve a entrar con tu correo y tu código.`;
		case 'conflict':
			return `No se pudo ${action}: otra persona guardó cambios en este mismo momento.`;
		case 'duplicate':
			return `No se pudo ${action}: ya existe un elemento con ese nombre o código.`;
		case 'rate':
			return `No se pudo ${action}: hubo demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo.`;
		case 'server':
			return `No se pudo ${action}: el servidor tuvo un problema. Vuelve a intentarlo en unos minutos.`;
		default:
			return `No se pudo ${action}. Vuelve a intentarlo en unos momentos.`;
	}
}

/** Texto técnico breve para soporte (código y mensaje original), o cadena vacía. */
export function technicalDetail(caught: unknown): string {
	const { message, code, status } = fields(caught);
	const parts = [status ? `HTTP ${status}` : '', code, message].filter((part) => part !== '');
	return parts.join(' · ').slice(0, 300);
}
