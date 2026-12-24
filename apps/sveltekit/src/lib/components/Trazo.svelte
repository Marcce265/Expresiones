<script lang="ts" module>
	/** Iconos de línea fina de la tienda (caja de 24, trazo 1,4). */
	const trazos = {
		lupa: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM15.500 15.500l5 5',
		bolsa: 'M5 8h14l1 12.500H4zM8.500 10.500V7a3.500 3.500 0 0 1 7 0v3.500',
		izq: 'M20 12H4m6-6-6 6 6 6',
		der: 'M4 12h16m-6-6 6 6-6 6',
		abajo: 'm6 9.500 6 6 6-6',
		mas: 'M12 5v14M5 12h14',
		menos: 'M5 12h14',
		ok: 'm5 12.500 5 5L19.500 7',
		x: 'M6 6l12 12M18 6 6 18'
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
	stroke-width="1.4"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	<path d={trazos[name]} />
</svg>
