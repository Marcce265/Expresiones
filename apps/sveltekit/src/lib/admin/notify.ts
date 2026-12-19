import { notices } from '#lib/ui/notice.svelte.ts';

/**
 * Avisos del panel. Usan el mismo almacén que la tienda, pero el panel los dibuja con
 * `AdminNotice` (errores completos, sin recortar, con botón de cerrar y más tiempo).
 */
export const notify = {
	success(message: string) {
		notices.show(message, { tone: 'success', durationMs: 3000 });
	},
	info(message: string) {
		notices.show(message, { tone: 'info', durationMs: 4500 });
	},
	/** Los errores duran lo suficiente para leerlos (≥ 8 s) y se pueden cerrar a mano. */
	error(message: string, action?: { label: string; run: () => void }) {
		notices.show(message, {
			tone: 'error',
			durationMs: action ? 15000 : 9000,
			actionLabel: action?.label,
			onAction: action?.run
		});
	}
};
