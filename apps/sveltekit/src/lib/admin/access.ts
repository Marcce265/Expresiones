import { sanitizeText } from '#lib/domain/validation.ts';
import { errorKind } from './errors.ts';

export type AccessState =
	| { mode: 'denied' }
	| { mode: 'enroll' }
	| { mode: 'challenge'; factorId: string }
	| { mode: 'allowed' };

interface AuthError {
	message: string;
}
export interface AccessClient {
	from(table: string): {
		select(columns: string): {
			eq(column: string, value: string): { maybeSingle(): PromiseLike<{ data: unknown; error: AuthError | null }> };
		};
	};
	auth: {
		mfa: {
			getAuthenticatorAssuranceLevel(): PromiseLike<{
				data: { currentLevel: string | null } | null;
				error: AuthError | null;
			}>;
			listFactors(): PromiseLike<{
				data: { totp: { id: string }[] } | null;
				error: AuthError | null;
			}>;
		};
	};
}

/**
 * `_checkAccess`: primero la lista de administradores (la fila propia de `admins`), luego el
 * nivel AAL2. Sin factor TOTP verificado se ofrece inscribirlo; con factor se pide el código.
 */
export async function checkAccess(client: AccessClient, userId: string): Promise<AccessState> {
	const admin = await client.from('admins').select('user_id').eq('user_id', userId).maybeSingle();
	if (admin.error) throw new Error(admin.error.message);
	if (!admin.data) return { mode: 'denied' };

	const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
	if (assurance.error) throw new Error(assurance.error.message);
	if (assurance.data?.currentLevel === 'aal2') return { mode: 'allowed' };

	const factors = await client.auth.mfa.listFactors();
	if (factors.error) throw new Error(factors.error.message);
	const first = factors.data?.totp[0];
	return first ? { mode: 'challenge', factorId: first.id } : { mode: 'enroll' };
}

const MSG_NETWORK = 'No se pudo conectar. Revisa tu internet e inténtalo otra vez.';
const MSG_RATE = 'Demasiados intentos. Espera un minuto antes de volver a intentar.';
const MSG_SERVER = 'El servicio no responde. Inténtalo en unos minutos.';
const MSG_GENERIC = 'No se pudo validar el acceso en este momento. Inténtalo otra vez.';

function authFields(error: unknown): { message: string; code: string; status: number | null } {
	const value = (error ?? {}) as { message?: unknown; code?: unknown; status?: unknown };
	const status = Number(value.status);
	return {
		message: String(error instanceof Error ? error.message : typeof error === 'string' ? error : (value.message ?? '')).toLowerCase(),
		code: value.code === undefined || value.code === null ? '' : String(value.code).toLowerCase(),
		status: Number.isFinite(status) && status > 0 ? status : null
	};
}

/** Mensaje para fallos de red, límite de intentos y servidor; `null` si es otro tipo de fallo. */
function transportMessage(error: unknown): string | null {
	const { message, code, status } = authFields(error);
	if (/over_request_rate_limit|over_email_send_rate_limit/.test(code) || /demasiados intentos/.test(message)) return MSG_RATE;
	const kind = errorKind(error);
	if (kind === 'network' || kind === 'timeout' || /socket|network/.test(message)) return MSG_NETWORK;
	if (kind === 'rate') return MSG_RATE;
	if (kind === 'server' || (status !== null && status >= 500)) return MSG_SERVER;
	return null;
}

/** `_friendlyAuthMessage`. */
export function friendlyAuthMessage(error: unknown): string {
	return transportMessage(error) ?? MSG_GENERIC;
}

/** Mensaje de un fallo de `signInWithPassword`. */
export function loginErrorMessage(error: unknown): string {
	const { message, code } = authFields(error);
	if (message.includes('invalid login') || code === 'invalid_credentials') return 'Correo o contraseña incorrectos.';
	return friendlyAuthMessage(error);
}

/** Mensaje de un fallo al verificar el código de la app autenticadora. */
export function mfaErrorMessage(error: unknown): string {
	const transport = transportMessage(error);
	if (transport) return transport;
	const { message, code, status } = authFields(error);
	if (code.startsWith('mfa_') || /invalid.*(totp|code)|code.*(invalid|expired)/.test(message) || status === 400 || status === 422) {
		return 'Código incorrecto o vencido. Escribe el que muestra tu app ahora.';
	}
	return 'No se pudo verificar el código. Inténtalo otra vez.';
}

/**
 * Regla local de la contraseña nueva: la del original (`admin_portal.dart`), 12 o más caracteres.
 * Si el servidor exige algo más, su respuesta se traduce en `passwordErrorMessage`.
 */
export function passwordProblem(password: string): string | null {
	if (password.length < 12) return 'Usa al menos 12 caracteres.';
	return null;
}

/** Mensaje de un fallo de `updateUser({ password })`. */
export function passwordErrorMessage(error: unknown): string {
	const { message, code } = authFields(error);
	if (code === 'same_password' || /different from the old/.test(message)) return 'La nueva contraseña debe ser distinta de la actual.';
	if (code === 'weak_password' || /password should|at least one character|weak/.test(message)) {
		return 'El servidor considera esta contraseña muy débil. Usa una más larga y combina mayúsculas, minúsculas, números y símbolos.';
	}
	if (code === 'reauthentication_needed' || /reauthentication/.test(message)) {
		return 'Por seguridad, cierra sesión, vuelve a entrar e inténtalo de nuevo.';
	}
	const transport = transportMessage(error);
	if (transport) return transport;
	return 'No se pudo guardar la contraseña. Inténtalo otra vez.';
}

export function cleanEmail(value: string): string {
	return sanitizeText(value, { maxLength: 160 });
}

/** `ClientRateLimiter`: ventana deslizante por cubeta. */
export class RateLimiter {
	#buckets = new Map<string, number[]>();
	constructor(private readonly clock: () => number = Date.now) {}

	/** Segundos hasta que la cubeta tenga un hueco libre; 0 si ya lo tiene. */
	secondsUntilFree(bucket: string, maxAttempts: number, windowMs: number): number {
		const now = this.clock();
		const recent = (this.#buckets.get(bucket) ?? []).filter((stamp) => stamp > now - windowMs);
		if (recent.length < maxAttempts) return 0;
		const oldest = recent[recent.length - maxAttempts];
		return Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
	}

	enforce(bucket: string, maxAttempts: number, windowMs: number, message: string): void {
		const now = this.clock();
		const recent = (this.#buckets.get(bucket) ?? []).filter((stamp) => stamp > now - windowMs);
		if (recent.length >= maxAttempts) {
			this.#buckets.set(bucket, recent);
			throw new Error(message);
		}
		recent.push(now);
		this.#buckets.set(bucket, recent);
	}
}

export const rateLimiter = new RateLimiter();

export const validEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
export const validTotp = (value: string): boolean => /^\d{6}$/.test(value.trim());

/** Clave en grupos de 4 («JBSW Y3DP …»). */
export const groupSecret = (secret: string): string => secret.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
