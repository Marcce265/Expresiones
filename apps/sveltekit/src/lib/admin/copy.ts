/** Textos comunes del panel: las mismas palabras para la misma acción en todas las pantallas. */
export const discardCopy = {
	title: '¿Descartar los cambios?',
	message: 'Los cambios que no guardaste se perderán.',
	keep: 'Seguir editando',
	discard: 'Descartar cambios'
} as const;

/** Salir de una sección con cambios sin publicar. */
export const leaveCopy = {
	title: '¿Descartar los cambios?',
	message: 'Tienes cambios sin guardar en esta pantalla. Si sales ahora, se perderán.',
	keep: 'Seguir editando',
	discard: 'Descartar cambios y salir'
} as const;
