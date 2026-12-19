/** Resultado de revisar las variables públicas de Supabase (`SupabaseBootstrap.initialize`). */
export type SupabaseConfigCheck = { ok: true } | { ok: false; message: string };

function decodeJwtRole(token: string): string {
	const parts = token.split('.');
	if (parts.length !== 3) return '';
	try {
		const base64 = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
		const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
		const bytes = Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
		const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
		if (typeof payload === 'object' && payload !== null && 'role' in payload) {
			return String((payload as { role: unknown }).role ?? '').toLowerCase().trim();
		}
	} catch {
		// No es un JWT decodificable: se continúa.
	}
	return '';
}

/** `InputSanitizer.isServiceRoleOrSecretKey`: ¿es una clave privada de servidor? */
export function isServiceRoleOrSecretKey(key: string): boolean {
	const trimmed = key.trim();
	if (trimmed === '') return false;
	const lower = trimmed.toLowerCase();
	if (lower.startsWith('sb_secret_') || lower.includes('service_role') || lower.startsWith('sbp_')) return true;
	const role = decodeJwtRole(trimmed);
	return role === 'service_role' || role === 'supabase_admin';
}

/** Mismas comprobaciones y mensajes que `SupabaseBootstrap.initialize` del original. */
export function checkSupabaseConfig(url: string | undefined, key: string | undefined): SupabaseConfigCheck {
	const cleanUrl = (url ?? '').trim();
	const cleanKey = (key ?? '').trim();
	if (cleanUrl === '' || cleanKey === '') {
		return {
			ok: false,
			message:
				'Faltan PUBLIC_SUPABASE_URL y PUBLIC_SUPABASE_PUBLISHABLE_KEY. Inicia el panel con las variables del proyecto Supabase de Expresiones.'
		};
	}
	let parsed: URL | null = null;
	try {
		parsed = new URL(cleanUrl);
	} catch {
		parsed = null;
	}
	if (parsed === null || parsed.protocol !== 'https:' || parsed.hostname === '') {
		return {
			ok: false,
			message: 'La dirección de Supabase no es válida. Revisa la configuración de publicación antes de volver a abrir el panel.'
		};
	}
	if (isServiceRoleOrSecretKey(cleanKey)) {
		return {
			ok: false,
			message:
				'Bloqueado por seguridad: se detectó una clave privada (service_role) en lugar de la clave pública (publishable/anon).'
		};
	}
	return { ok: true };
}
