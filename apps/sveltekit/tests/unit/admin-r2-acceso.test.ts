import { describe, expect, it } from 'vitest';
import {
	RateLimiter,
	friendlyAuthMessage,
	groupSecret,
	loginErrorMessage,
	mfaErrorMessage,
	passwordErrorMessage,
	passwordProblem,
	validEmail
} from '../../src/lib/admin/access.ts';

const apiError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code, name: 'AuthApiError' });
const retryable = Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 });

describe('acceso · mensajes', () => {
	it('distingue red, límite, servidor y genérico sin jerga', () => {
		expect(friendlyAuthMessage(retryable)).toMatch(/No se pudo conectar/);
		expect(friendlyAuthMessage(apiError(429, 'over_request_rate_limit', 'rate'))).toMatch(/Demasiados intentos/);
		expect(friendlyAuthMessage(apiError(503, '', 'down'))).toMatch(/no responde/);
		for (const text of [friendlyAuthMessage(retryable), friendlyAuthMessage(new Error('x'))]) {
			expect(text).not.toMatch(/Supabase|2FA|TOTP/);
		}
	});

	it('login: credenciales incorrectas vs fallos de transporte', () => {
		expect(loginErrorMessage(apiError(400, 'invalid_credentials', 'Invalid login credentials'))).toBe('Correo o contraseña incorrectos.');
		expect(loginErrorMessage(retryable)).toMatch(/No se pudo conectar/);
		expect(loginErrorMessage(apiError(429, 'over_request_rate_limit', 'x'))).toMatch(/Espera un minuto/);
	});

	it('código: incorrecto solo si el servidor lo dijo; red y 429 no se disfrazan de código malo', () => {
		expect(mfaErrorMessage(apiError(400, 'mfa_verification_failed', 'Invalid TOTP code entered'))).toMatch(/Código incorrecto o vencido/);
		expect(mfaErrorMessage(retryable)).toMatch(/No se pudo conectar/);
		expect(mfaErrorMessage(apiError(429, 'over_request_rate_limit', 'x'))).toMatch(/Demasiados intentos/);
		expect(mfaErrorMessage(apiError(500, '', 'boom'))).toMatch(/no responde/);
		expect(mfaErrorMessage(new TypeError('raro'))).toBe('No se pudo verificar el código. Inténtalo otra vez.');
		expect(mfaErrorMessage(new Error('Error: x'))).not.toMatch(/Error:/);
	});

	it('contraseña: mensajes en español y regla local', () => {
		expect(passwordErrorMessage(apiError(422, 'weak_password', 'Password should contain at least one character of each: abc'))).toMatch(/muy débil/);
		expect(passwordErrorMessage(apiError(422, 'same_password', 'New password should be different from the old password.'))).toMatch(/distinta/);
		expect(passwordErrorMessage(apiError(401, 'reauthentication_needed', 'Password update requires reauthentication'))).toMatch(/vuelve a entrar/);
		expect(passwordErrorMessage(retryable)).toMatch(/No se pudo conectar/);
		expect(passwordErrorMessage(new Error('Failed to fetch'))).not.toMatch(/Failed/);
		expect(passwordProblem('Corta1')).toBe('Usa al menos 12 caracteres.');
		// Regla del original: solo longitud (el servidor decide lo demás).
		expect(passwordProblem('todominusculas123')).toBeNull();
		expect(passwordProblem('una-clave-larga-123')).toBeNull();
		expect(passwordProblem('UnaClaveLarga123')).toBeNull();
	});
});

describe('acceso · entradas', () => {
	it('correo con forma razonable', () => {
		expect(validEmail('a@b')).toBe(false);
		expect(validEmail('a b@c.com')).toBe(false);
		expect(validEmail(' admin@expresiones.pe ')).toBe(true);
	});

	it('clave agrupada de 4 en 4', () => {
		expect(groupSecret('JBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP');
		expect(groupSecret('JBSWY3DPEH')).toBe('JBSW Y3DP EH');
	});

	it('cuenta regresiva del bloqueo local', () => {
		let now = 0;
		const limiter = new RateLimiter(() => now);
		expect(limiter.secondsUntilFree('b', 2, 60_000)).toBe(0);
		limiter.enforce('b', 2, 60_000, 'x');
		now = 10_000;
		limiter.enforce('b', 2, 60_000, 'x');
		expect(() => limiter.enforce('b', 2, 60_000, 'x')).toThrow();
		expect(limiter.secondsUntilFree('b', 2, 60_000)).toBe(50);
		now = 60_001;
		expect(limiter.secondsUntilFree('b', 2, 60_000)).toBe(0);
	});
});
