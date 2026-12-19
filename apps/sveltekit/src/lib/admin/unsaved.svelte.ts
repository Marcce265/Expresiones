import { untrack } from 'svelte';
/**
 * Registro de pantallas con cambios sin guardar (editor de producto, Entrega y formulario,
 * Contenido de la web). El panel lo consulta antes de cambiar de sección, cerrar sesión o
 * cerrar la pestaña.
 */
class UnsavedChanges {
	#sources = $state<Record<string, boolean>>({});

	get dirty(): boolean {
		return Object.values(this.#sources).some(Boolean);
	}

	set(source: string, dirty: boolean): void {
		if ((this.#sources[source] ?? false) !== dirty) this.#sources[source] = dirty;
	}

	clear(source?: string): void {
		if (source === undefined) this.#sources = {};
		else delete this.#sources[source];
	}
}

export const unsaved = new UnsavedChanges();

/** Para `$effect`: marca la fuente mientras exista el componente y la limpia al desmontarlo. */
export function trackUnsaved(source: string, isDirty: () => boolean): () => void {
	const dirty = isDirty();
	untrack(() => unsaved.set(source, dirty));
	return () => unsaved.clear(source);
}
