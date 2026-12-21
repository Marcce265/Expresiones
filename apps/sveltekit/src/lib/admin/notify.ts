import { notices } from '#lib/ui/notice.svelte.ts';

/**
 * Avisos del panel. Usan el mismo almacén que la tienda, pero el panel los dibuja con
 * `AdminNotice` (tarjeta oscura arriba a la derecha, igual que la tienda; los errores duran más y se pueden cerrar).
 */
export const notify = {
	success(message: string) {
		notices.show(message, { tone: 'success', durationMs: 4000 });
	},
	info(message: string) {
		notices.show(message, { tone: 'info', durationMs: 4000 });
	},
	/** Los errores duran lo suficiente para leerlos (~6 s) y se pueden cerrar a mano. */
	error(message: string, action?: { label: string; run: () => void }) {
		notices.show(message, {
			tone: 'error',
			durationMs: action ? 10000 : 6000,
			actionLabel: action?.label,
			onAction: action?.run
		});
	}
};
