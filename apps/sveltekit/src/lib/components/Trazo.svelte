<script lang="ts" module>
	/** Iconos de línea fina de la tienda (caja de 24, trazo 1,8). */
	const trazos = {
		lupa: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM15.500 15.500l5 5',
		bolsa: 'M5 8h14l1 12.500H4zM8.500 10.500V7a3.500 3.500 0 0 1 7 0v3.500',
		izq: 'M20 12H4m6-6-6 6 6 6',
		der: 'M4 12h16m-6-6 6 6-6 6',
		abajo: 'm6 9.500 6 6 6-6',
		mas: 'M12 5v14M5 12h14',
		menos: 'M5 12h14',
		ok: 'm5 12.500 5 5L19.500 7',
		x: 'M6 6l12 12M18 6 6 18',
		casa: 'm4 11 8-7 8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.500a.5.5 0 0 1-.5-.5z',
		cuadros: 'M4.500 4.500h6v6h-6zM13.500 4.500h6v6h-6zM4.500 13.500h6v6h-6zM13.500 13.500h6v6h-6z',
		duda: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.500 9.700a2.600 2.600 0 1 1 3.700 2.300c-.8.4-1.200.9-1.200 1.800M12 16.900v.1',
		tienda: 'M4.500 10v9.500h15V10M3 9l2-4.500h14L21 9c0 3-4.500 3-4.500 0 0 3-4.500 3-4.500 0 0 3-4.500 3-4.500 0C7.500 12 3 12 3 9ZM10 19.500V15h4v4.500',
		camion: 'M3 6h11v10.500H9.500M5 16.500H3V6M14 9.500h3.700l3.300 3.700v3.300h-2M14 16.500h1M9.500 17a2.200 2.200 0 1 1-4.400 0 2.200 2.200 0 0 1 4.400 0ZM19.300 17a2.200 2.200 0 1 1-4.400 0 2.200 2.200 0 0 1 4.400 0Z',
		celular: 'M8.500 3.500h7a1.500 1.500 0 0 1 1.500 1.500v14a1.500 1.500 0 0 1-1.500 1.500h-7A1.500 1.500 0 0 1 7 19V5a1.500 1.500 0 0 1 1.500-1.500ZM11 17.500h2',
		porciento: 'M6 18 18 6M9.500 7.500a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM18.500 16.500a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z'
	} as const;
	export type TrazoName = keyof typeof trazos;
</script>

<script lang="ts">
	interface Props {
		name: TrazoName;
		size?: number;
		class?: string;
	}
	let { name, size = 22, class: className = '' }: Props = $props();
</script>

<svg
	class={['shrink-0', className]}
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.8"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	<path d={trazos[name]} />
</svg>
