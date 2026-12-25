import { supabaseCheck, supabasePublishableKey, supabaseUrl } from '#lib/config/public.ts';
import { cartStore } from '#lib/cart/store.svelte.ts';
import { metrics } from '#lib/metrics/client.ts';
import { clearQuoteActivity, QUOTE_ACTIVITY_KEY } from '#lib/metrics/quote-activity.ts';
import { QUOTE_CACHE_KEY, QUOTE_DONE_KEY } from '#lib/quote/submit.ts';
import { CART_STORAGE_KEY } from '#lib/domain/cart.ts';
import { CONSENT_LOG_KEY, resetConsentSession, recordConsent, type ConsentContext } from './consent';
import { DRAFT_KEY, emptyDraft, readDraft, writeDraft, type CoordinationDraft } from './draft';

function safeStorage(): Storage | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

/** Datos de coordinación: se guardan solo al enviar «Datos» (`AppStore.updateDetails`). */
class CheckoutStore {
	draft = $state.raw<CoordinationDraft>(emptyDraft());
	/** `true` cuando ya se leyó el almacenamiento del navegador. */
	ready = $state(false);
	#storage: Storage | null = null;

	start(): void {
		if (this.ready || typeof window === 'undefined') return;
		this.#storage = safeStorage();
		this.draft = readDraft(this.#storage);
		this.ready = true;
	}

	update(draft: CoordinationDraft): void {
		this.draft = draft;
		writeDraft(this.#storage, draft);
	}

	/** Constancia local y, una vez por sesión, `POST /rest/v1/legal_consents`. */
	recordConsent(options: {
		context: ConsentContext;
		customerName: string;
		customerPhone: string;
		timestamp: Date;
	}): void {
		void recordConsent({
			...options,
			termsAccepted: true,
			privacyAccepted: true,
			storage: this.#storage,
			target: supabaseCheck.ok ? { url: supabaseUrl, publishableKey: supabasePublishableKey } : null,
		});
	}

	/** El mensaje salió por WhatsApp: métricas anónimas y fin de la actividad pendiente. */
	recordQuoteSent(lines: readonly { productSlug: string; quantity: number }[]): void {
		metrics.recordQuoteSent(lines);
		clearQuoteActivity(this.#storage);
		this.update({ ...this.draft, quotedAt: new Date().toISOString() });
	}

	/** Borra los datos de compra del navegador sin cerrar la sesión del panel ni alterar preferencias. */
	clearLocalData(): boolean {
		this.draft = emptyDraft();
		cartStore.clear();
		resetConsentSession();
		let complete = true;
		for (const key of [DRAFT_KEY, CONSENT_LOG_KEY, CART_STORAGE_KEY, QUOTE_ACTIVITY_KEY, QUOTE_CACHE_KEY, QUOTE_DONE_KEY]) {
			try {
				const storage = key === QUOTE_CACHE_KEY || key === QUOTE_DONE_KEY ? window.sessionStorage : window.localStorage;
				storage.removeItem(key);
			} catch {
				// Intentar también el resto si el navegador bloquea un almacén.
				complete = false;
			}
		}
		return complete;
	}
}

export const checkoutStore = new CheckoutStore();
