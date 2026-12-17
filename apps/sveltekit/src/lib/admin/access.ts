import { sanitizeText } from '#lib/domain/validation.ts';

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

/** `_friendlyAuthMessage`. */
export function friendlyAuthMessage(error: unknown): string {
	const detail = String(error instanceof Error ? error.message : error).toLowerCase();
	if (detail.includes('failed to fetch') || detail.includes('network') || detail.includes('socket')) {
		return 'No se pudo conectar con Supabase. Revisa tu conexión e inténtalo otra vez.';
	}
	return 'No se pudo validar el acceso en este momento. Inténtalo otra vez.';
}

/** Mensaje de un fallo de `signInWithPassword`. */
export function loginErrorMessage(error: unknown): string {
	const message = String(error instanceof Error ? error.message : error).toLowerCase();
	return message.includes('invalid login') ? 'Correo o contraseña incorrectos.' : friendlyAuthMessage(error);
}

export function cleanEmail(value: string): string {
	return sanitizeText(value, { maxLength: 160 });
}

/** `ClientRateLimiter`: ventana deslizante por cubeta. */
export class RateLimiter {
	#buckets = new Map<string, number[]>();
	constructor(private readonly clock: () => number = Date.now) {}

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

export const validEmail = (value: string): boolean => value.includes('@');
export const validTotp = (value: string): boolean => /^\d{6}$/.test(value.trim());
