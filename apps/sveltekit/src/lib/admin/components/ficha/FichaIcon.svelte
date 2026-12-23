<script lang="ts" module>
	const paths = {
		mas: '<path d="M12 5v14M5 12h14"/>',
		x: '<path d="M6 6l12 12M18 6L6 18"/>',
		atras: '<path d="M15 5l-7 7 7 7"/>',
		camara: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
		deshacer: '<path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11h-3"/>',
		copia: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V4H4v12h4"/>',
		basura: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
		abajo: '<path d="M6 9l6 6 6-6"/>',
		caja: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
		fotos: '<rect x="3" y="7" width="14" height="13" rx="2.5"/><path d="M7 7V4h14v13h-4M3 17l4-4 4 4 2-2 4 4"/>',
		mover: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
		izq: '<path d="M15 5l-7 7 7 7"/>',
		der: '<path d="M9 5l7 7-7 7"/>',
		lista: '<path d="M4 6h16M4 12h16M4 18h10"/>'
	} as const;
	export type FichaIconName = keyof typeof paths;
</script>

<script lang="ts">
	let { name, size = 20 }: { name: FichaIconName; size?: number } = $props();
</script>

<!-- Trazados constantes del panel (nunca datos del usuario). -->
<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none;display:block">{@html paths[name]}</svg>
