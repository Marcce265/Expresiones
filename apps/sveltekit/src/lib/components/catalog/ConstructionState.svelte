<script lang="ts">
	interface Props {
		label: string;
		koreanPaper: boolean;
	}
	let { label, koreanPaper }: Props = $props();

	const message = $derived(
		koreanPaper
			? 'Estamos preparando los pliegos más hermosos y exclusivos para tus ramos y manualidades. ¡Muy pronto disponibles para cotizar!'
			: 'Estamos preparando las coronas más hermosas y exclusivas para tus reinas, quinceañeras y eventos especiales. ¡Muy pronto disponibles para cotizar!'
	);
</script>

<div class="mx-auto flex flex-col items-center px-5 pt-3 pb-5 text-center md:px-8" data-testid="construction-state">
	<div class="relative flex h-[240px] items-center justify-center">
		<span class="absolute h-[220px] w-[220px] rounded-full bg-pink-soft/60"></span>
		<img
			src="/images/jashy_constructora.webp"
			alt="Jashy con casco y herramientas de construcción"
			class="relative h-[240px] w-auto object-contain"
			decoding="async"
		/>
	</div>
	<p class="mt-[10px] text-[13px] font-extrabold tracking-[2.2px] text-pink-strong md:mt-[14px] md:text-[15px]">SECCIÓN EN CONSTRUCCIÓN</p>
	<h2 class="mt-[6px] max-w-[760px] text-[28px] leading-[1.08] font-bold md:mt-2 md:text-[38px]">¡{label} muy pronto!</h2>
	<p class="mt-2 max-w-[560px] text-[13.5px] leading-[1.5] text-muted md:mt-3 md:text-[15px]">{message}</p>
</div>
