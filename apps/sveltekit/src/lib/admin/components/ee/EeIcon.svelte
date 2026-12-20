<script lang="ts" module>
	/** Mapa `paths` del HTML aprobado: mismos trazados, grosor y extremos redondeados. */
	export const eePaths = {
		plus: '<path d="M5 12h14M12 5v14"/>',
		trash: '<path d="M3 6h18M6 6l1 15h10l1-15m-9 0V3h6v3M10 10v7m4-7v7"/>',
		open: '<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
		save: '<path d="M4 3h13l4 4v14H3V3zM8 3v6h8V3M7 21v-8h10v8"/>',
		copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M5 16H3V3h13v2"/>',
		camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>',
		cover: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="1.7"/><path d="M4 18l5-5 3 3 5-6 4 5"/>',
		activity: '<path d="M4 20h16M6 16V9m6 7V4m6 12v-5"/>',
		leave: '<path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5"/>',
		left: '<path d="m15 5-7 7 7 7"/>',
		right: '<path d="m9 5 7 7-7 7"/>',
		filters:
			'<path d="M3 6h3m4 0h11M3 12h11m4 0h3M3 18h4m4 0h10"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
		sort: '<path d="M7 20V4m-4 4 4-4 4 4m6-4v16m-4-4 4 4 4-4"/>',
		search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
		x: '<path d="m6 6 12 12M18 6 6 18"/>',
		pencil: '<path d="m15.5 5.5 3 3M4 20l4.5-1 12-12a2.1 2.1 0 0 0 0-3l-.5-.5a2.1 2.1 0 0 0-3 0l-12 12z"/>',
		grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
		truck: '<path d="M3 17V5h12v12H9m-6 0h1m11-9h4l3 5v4h-1m-6 0h1"/><circle cx="6.5" cy="17.5" r="2.3"/><circle cx="18.5" cy="17.5" r="2.3"/>',
		menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
		star: '<path d="m12 2.5 3 6.1 6.7.9-4.9 4.8 1.2 6.6-6-3.1-6 3.1 1.2-6.6-4.9-4.8 6.7-.9Z"/>',
		check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
		minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
		eye: '<path d="M3 3l18 18M10 5a10 10 0 0 1 12 7 14 14 0 0 1-3 4M6 6.5A14 14 0 0 0 2 12q5 10 15 6M10 10a3 3 0 0 0 4 4"/>',
		up: '<path d="m6 15 6-6 6 6"/>',
		down: '<path d="m6 9 6 6 6-6"/>',
		grip: '<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" stroke-width="3.2"/>',
		book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6"/>',
		done: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
		quote: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
		phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
		pin: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
		chat: '<path d="M4 5h16v11H9l-5 4z"/>'
	} as const;
	export type EeIconName = keyof typeof eePaths;
</script>

<script lang="ts">
	let { name }: { name: EeIconName } = $props();
</script>

<!-- Trazados constantes del propio panel (nunca datos del usuario). -->
<svg class="i" viewBox="0 0 24 24" aria-hidden="true">{@html eePaths[name]}</svg>
