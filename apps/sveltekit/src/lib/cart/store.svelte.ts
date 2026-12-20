import {
	addCartLine,
	cartQuantity,
	readCart,
	reconcileCart,
	removeCartLine,
	updateCartQuantity,
	writeCart,
} from '#lib/domain/cart.ts';
import {
	quoteAmounts,
	resolveQuoteLines,
	type PricingProduct,
	type QuoteLine,
	type ResolvedQuoteLine,
} from '#lib/domain/pricing.ts';
import { metrics } from '#lib/metrics/client.ts';
import { clearQuoteActivity, markQuoteActivity, takeAbandonedQuote } from '#lib/metrics/quote-activity.ts';

function safeStorage(): Storage | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

export interface CartAddEvent {
	product: PricingProduct;
	/** Unidades que realmente entraron al carrito. */
	added: number;
}

/** Carrito de la visita: mismas reglas y misma clave de almacenamiento que Flutter. */
class CartStore {
	lines = $state.raw<readonly QuoteLine[]>([]);
	/** `true` cuando ya se leyó el carrito guardado en el navegador. */
	ready = $state(false);
	#started = false;
	#storage: Storage | null = null;
	#addListeners = new Set<(event: CartAddEvent) => void>();

	/** Avisa cada vez que `add` mete unidades al carrito (el vuelo de la foto). Devuelve cómo cancelar. */
	onAdd(listener: (event: CartAddEvent) => void): () => void {
		this.#addListeners.add(listener);
		return () => this.#addListeners.delete(listener);
	}

	/** Total de unidades (el número del icono del carrito). */
	readonly count = $derived(cartQuantity(this.lines));

	start(): void {
		if (this.#started || typeof window === 'undefined') return;
		this.#started = true;
		this.#storage = safeStorage();
		if (this.#storage) this.lines = readCart(this.#storage);
		this.ready = true;
		// Una cotización con más de 24 h sin actividad se cuenta como abandonada (una sola vez).
		if (takeAbandonedQuote(this.#storage, Date.now())) metrics.recordQuoteAbandoned();
		// Otra pestaña modificó el carrito.
		window.addEventListener('storage', (event) => {
			if (event.storageArea === this.#storage) this.#reload();
		});
	}

	#reload(): void {
		if (this.#storage) this.lines = readCart(this.#storage);
	}

	#commit(next: readonly QuoteLine[]): void {
		this.lines = next;
		if (this.#storage) writeCart(this.#storage, next);
		markQuoteActivity(this.#storage, cartQuantity(next), Date.now());
	}

	/** `AppStore.clearLocalData`: vacía el carrito y la actividad medida de este dispositivo. */
	clear(): void {
		this.lines = [];
		if (this.#storage) writeCart(this.#storage, []);
		clearQuoteActivity(this.#storage);
	}

	/** Quita del carrito lo que ya no existe en el catálogo (migraciones incluidas). */
	reconcile(products: ReadonlyMap<string, PricingProduct>): void {
		const next = reconcileCart(this.lines, products);
		const changed = JSON.stringify(next) !== JSON.stringify(this.lines);
		if (changed) this.#commit(next);
	}

	/** `AppStore.addProduct`: devuelve `false` si no hay stock, supera el límite o no existe. */
	add(
		product: PricingProduct,
		options: { quantity?: number; variantId?: string | null; customization?: string } = {},
	): boolean {
		const next = addCartLine(this.lines, product, options);
		if (next === this.lines) return false;
		const before = this.lines;
		this.#commit(next);
		const added = cartQuantity(next) - cartQuantity(before);
		if (added > 0) {
			metrics.recordProductAdded(product.id, added);
			for (const listener of this.#addListeners) {
				try {
					listener({ product, added });
				} catch {
					// Un efecto visual nunca rompe el carrito.
				}
			}
		}
		return true;
	}

	setQuantity(line: QuoteLine, product: PricingProduct, quantity: number): void {
		this.#commit(updateCartQuantity(this.lines, line, product, quantity));
	}

	remove(line: QuoteLine): void {
		this.#commit(removeCartLine(this.lines, line));
	}

	resolved(products: ReadonlyMap<string, PricingProduct>): ResolvedQuoteLine[] {
		return resolveQuoteLines(this.lines, products);
	}

	amounts(resolved: readonly ResolvedQuoteLine[]) {
		return quoteAmounts(resolved);
	}
}

export const cartStore = new CartStore();
