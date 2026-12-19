/**
 * Abre un enlace externo en otra pestaña (`launchUrl` del original). Devuelve `false` solo si el
 * navegador bloqueó la ventana (`window.open` devolvió `null`).
 *
 * No se usa la característica `noopener`: por especificación hace que `window.open` devuelva siempre
 * `null`, y no se podría distinguir una ventana bloqueada de una abierta. En su lugar se anula
 * `opener` en la ventana devuelta, que es el equivalente seguro.
 */
export function openExternal(url: string): boolean {
	const opened = window.open(url, '_blank');
	if (opened === null) return false;
	try {
		opened.opener = null;
	} catch {
		// Ventana de otro origen: ya no tiene acceso a la nuestra.
	}
	return true;
}
