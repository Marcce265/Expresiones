import { sanitizeText } from '#lib/domain/validation.ts';
import { LEGAL_ACCEPTED_VIA, LEGAL_POLICY_VERSION } from './draft';

export type ConsentContext = 'checkout_coordination' | 'cookie_notice';

/** Registro local (`LegalConsentRecord`): constancia en este dispositivo. */
export interface ConsentRecord {
	context: string;
	customerName: string;
	customerPhone: string;
	termsAccepted: boolean;
	privacyAccepted: boolean;
	policyVersion: string;
	acceptedVia: string;
	acceptedAtUtc: string;
}

export const CONSENT_LOG_KEY = 'expresiones.legal_consent_log.v1';
const MAX_LOCAL_RECORDS = 150;

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export interface SupabaseTarget {
	url: string;
	publishableKey: string;
}

/** `LegalConsentRecord.formattedSummary`. */
export function consentSummary(record: ConsentRecord): string {
	const local = new Date(record.acceptedAtUtc);
	const two = (value: number): string => String(value).padStart(2, '0');
	const date = `${two(local.getDate())}/${two(local.getMonth() + 1)}/${local.getFullYear()} ${two(local.getHours())}:${two(local.getMinutes())}:${two(local.getSeconds())}`;
	return `Aceptado el ${date} (${record.acceptedVia} · versión ${record.policyVersion})`;
}

export function loadConsentHistory(storage: Pick<Storage, 'getItem'> | null): ConsentRecord[] {
	try {
		const raw = storage?.getItem(CONSENT_LOG_KEY);
		if (!raw) return [];
		const list: unknown = JSON.parse(raw);
		if (!Array.isArray(list)) return [];
		return list.filter((item): item is ConsentRecord => item !== null && typeof item === 'object');
	} catch {
		return [];
	}
}

/** Limitador por ventana (`ClientRateLimiter.tryAcquire`). */
export function createLimiter(maxAttempts: number, windowMs: number, now: () => number = Date.now) {
	let stamps: number[] = [];
	return (): boolean => {
		const current = now();
		stamps = stamps.filter((stamp) => current - stamp < windowMs);
		if (stamps.length >= maxAttempts) return false;
		stamps.push(current);
		return true;
	};
}

const sentThisSession = new Set<string>();
const insertLimiter = createLimiter(4, 60_000);

export interface RecordConsentOptions {
	context: ConsentContext;
	termsAccepted: boolean;
	privacyAccepted: boolean;
	customerName?: string;
	customerPhone?: string;
	acceptedVia?: string;
	timestamp?: Date;
	storage?: Store | null;
	target?: SupabaseTarget | null;
	fetcher?: Fetcher;
}

/**
 * `LegalConsentService.recordConsent`: guarda la constancia local y la inserta una vez por
 * sesión en `legal_consents` (RLS solo permite INSERT; el servidor fija id y fecha).
 */
export async function recordConsent(options: RecordConsentOptions): Promise<ConsentRecord> {
	if (!options.termsAccepted || !options.privacyAccepted) {
		throw new Error('Debes aceptar por separado los Términos y Condiciones y la Política de Privacidad.');
	}
	const record: ConsentRecord = {
		context: sanitizeText(options.context, { maxLength: 60 }),
		customerName: sanitizeText(options.customerName ?? '', { maxLength: 120 }),
		customerPhone: sanitizeText(options.customerPhone ?? '', { maxLength: 24 }),
		termsAccepted: true,
		privacyAccepted: true,
		policyVersion: LEGAL_POLICY_VERSION,
		acceptedVia: sanitizeText(options.acceptedVia ?? LEGAL_ACCEPTED_VIA, { maxLength: 80 }),
		acceptedAtUtc: (options.timestamp ?? new Date()).toISOString(),
	};
	const storage = options.storage ?? null;
	try {
		const existing = loadConsentHistory(storage);
		storage?.setItem(CONSENT_LOG_KEY, JSON.stringify([record, ...existing.slice(0, MAX_LOCAL_RECORDS - 1)]));
	} catch {
		// Sin almacenamiento: continúa sin fallar.
	}
	const target = options.target ?? null;
	const fetcher = options.fetcher ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
	if (target && fetcher) {
		const dedupKey = `legal_consent:${record.context}:${record.customerPhone}:${record.policyVersion}`;
		const isNew = !sentThisSession.has(dedupKey);
		if (isNew && insertLimiter()) {
			sentThisSession.add(dedupKey);
			try {
				await fetcher(`${target.url.replace(/\/+$/, '')}/rest/v1/legal_consents`, {
					method: 'POST',
					headers: {
						apikey: target.publishableKey,
						'Content-Type': 'application/json',
						Prefer: 'return=minimal',
					},
					body: JSON.stringify({
						context: record.context,
						customer_name: record.customerName,
						customer_phone: record.customerPhone,
						terms_accepted: true,
						privacy_accepted: true,
						policy_version: record.policyVersion,
						accepted_via: record.acceptedVia,
						accepted_at: record.acceptedAtUtc,
					}),
					keepalive: true,
				});
			} catch {
				// La constancia local queda guardada.
			}
		}
	}
	return record;
}

/** Olvida los datos usados para deduplicar los consentimientos de esta sesión. */
export function resetConsentSession(): void {
	sentThisSession.clear();
}
