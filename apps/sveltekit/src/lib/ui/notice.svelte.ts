export type NoticeTone = 'success' | 'info' | 'error';

export interface Notice {
	id: number;
	message: string;
	tone: NoticeTone;
	actionLabel: string | null;
	onAction: (() => void) | null;
	/** `snack`: barra inferior simple (SnackBar de Flutter); `toast`: aviso superior con icono. */
	style: 'toast' | 'snack';
	/** `true` mientras se desvanece. */
	leaving: boolean;
}

export interface NoticeOptions {
	tone?: NoticeTone;
	durationMs?: number;
	style?: 'toast' | 'snack';
	actionLabel?: string;
	onAction?: () => void;
}

/** Aviso flotante (`showAppNotice` de Flutter): uno a la vez, 2,4 s por defecto. */
class NoticeStore {
	current = $state<Notice | null>(null);
	#nextId = 1;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#leaveTimer: ReturnType<typeof setTimeout> | undefined;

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
			style: options.style ?? 'toast',
			leaving: false,
		};
		this.#timer = setTimeout(() => this.dismiss(id), options.durationMs ?? 2400);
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
