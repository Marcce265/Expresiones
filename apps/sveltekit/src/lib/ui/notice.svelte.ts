export type NoticeTone = 'success' | 'info' | 'error';

export interface Notice {
	id: number;
	message: string;
	tone: NoticeTone;
	actionLabel: string | null;
	onAction: (() => void) | null;
	/** `true` mientras se desvanece. */
	leaving: boolean;
}

export interface NoticeOptions {
	tone?: NoticeTone;
	durationMs?: number;
	actionLabel?: string;
	onAction?: () => void;
	/** Obsoleto: todos los avisos tienen ahora el mismo aspecto; se ignora (compatibilidad con el panel). */
	style?: 'toast' | 'snack';
}

/** Duración por defecto de un aviso. */
export const NOTICE_DURATION_MS = 4000;

/**
 * Único sistema de avisos de la tienda: una tarjeta oscura arriba (a la derecha en escritorio).
 * Uno a la vez; se va solo a los 4 s, se puede pausar (ratón o foco encima) y cerrar.
 */
class NoticeStore {
	current = $state<Notice | null>(null);
	#nextId = 1;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#leaveTimer: ReturnType<typeof setTimeout> | undefined;
	#remaining = NOTICE_DURATION_MS;
	#startedAt = 0;
	#paused = false;

	show(message: string, options: NoticeOptions = {}): void {
		clearTimeout(this.#timer);
		clearTimeout(this.#leaveTimer);
		const id = this.#nextId++;
		this.current = {
			id,
			message,
			tone: options.tone ?? 'success',
			actionLabel: options.actionLabel ?? null,
			onAction: options.onAction ?? null,
			leaving: false,
		};
		this.#remaining = options.durationMs ?? NOTICE_DURATION_MS;
		this.#arm(id);
	}

	#arm(id: number): void {
		clearTimeout(this.#timer);
		this.#paused = false;
		this.#startedAt = Date.now();
		this.#timer = setTimeout(() => this.dismiss(id), this.#remaining);
	}

	/** Detiene la cuenta atrás (ratón o foco sobre el aviso). */
	pause(id?: number): void {
		const notice = this.current;
		if (notice === null || notice.leaving || (id !== undefined && notice.id !== id)) return;
		if (this.#paused) return;
		this.#paused = true;
		clearTimeout(this.#timer);
		this.#remaining = Math.max(1000, this.#remaining - (Date.now() - this.#startedAt));
	}

	/** Reanuda la cuenta atrás con el tiempo que quedaba. */
	resume(id?: number): void {
		const notice = this.current;
		if (notice === null || notice.leaving || (id !== undefined && notice.id !== id)) return;
		if (!this.#paused) return;
		this.#arm(notice.id);
	}

	dismiss(id?: number): void {
		const notice = this.current;
		if (notice === null || (id !== undefined && notice.id !== id) || notice.leaving) return;
		clearTimeout(this.#timer);
		this.current = { ...notice, leaving: true };
		this.#leaveTimer = setTimeout(() => {
			if (this.current?.id === notice.id) this.current = null;
		}, 180);
	}
}

export const notices = new NoticeStore();
