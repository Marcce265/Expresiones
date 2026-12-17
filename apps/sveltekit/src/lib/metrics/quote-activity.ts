/**
 * Actividad anónima de la cotización (`CommerceTelemetryService`): solo dos marcas de
 * tiempo en este dispositivo, para saber si una cotización quedó abandonada.
 */
export const QUOTE_ACTIVITY_KEY = 'expresiones.telemetry.quote_activity.v1';
export const ABANDONMENT_THRESHOLD_MS = 24 * 60 * 60 * 1000;

interface QuoteActivity {
	startedAt: number;
	lastActivityAt: number;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function read(storage: Store): QuoteActivity | null {
	try {
		const raw = storage.getItem(QUOTE_ACTIVITY_KEY);
		if (!raw) return null;
		const value = JSON.parse(raw) as Partial<QuoteActivity>;
		return Number.isFinite(value.startedAt) && Number.isFinite(value.lastActivityAt)
			? { startedAt: value.startedAt!, lastActivityAt: value.lastActivityAt! }
			: null;
	} catch {
		return null;
	}
}

/** Llamar tras agregar, cambiar o quitar productos (`markQuoteActivity`). */
export function markQuoteActivity(storage: Store | null, itemCount: number, now: number): void {
	if (storage === null) return;
	try {
		if (itemCount <= 0) {
			storage.removeItem(QUOTE_ACTIVITY_KEY);
			return;
		}
		const previous = read(storage);
		storage.setItem(
			QUOTE_ACTIVITY_KEY,
			JSON.stringify({ startedAt: previous?.startedAt ?? now, lastActivityAt: now } satisfies QuoteActivity),
		);
	} catch {
		// Sin almacenamiento: no se mide.
	}
}

export function clearQuoteActivity(storage: Store | null): void {
	try {
		storage?.removeItem(QUOTE_ACTIVITY_KEY);
	} catch {
		// Ignorado.
	}
}

/** `detectAbandonedQuote`: `true` (una sola vez) si pasaron 24 h sin actividad. */
export function takeAbandonedQuote(storage: Store | null, now: number): boolean {
	if (storage === null) return false;
	const activity = read(storage);
	if (activity === null || now - activity.lastActivityAt < ABANDONMENT_THRESHOLD_MS) return false;
	clearQuoteActivity(storage);
	return true;
}
