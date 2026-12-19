<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	interface Props {
		title: string;
		/** Frase en español claro (ver `humanError`). */
		message: string;
		/** Detalle técnico para soporte; se muestra plegado. */
		detail?: string;
		onretry?: () => void;
		/** Segunda salida, p. ej. «Cerrar sesión» cuando reintentar no basta. */
		secondaryLabel?: string;
		onsecondary?: () => void;
		fullPage?: boolean;
	}
	let {
		title,
		message,
		detail = '',
		onretry,
		secondaryLabel,
		onsecondary,
		fullPage = true
	}: Props = $props();
</script>

<div
	class={['flex items-center justify-center bg-canvas p-6', fullPage ? 'min-h-dvh' : 'min-h-[320px]']}
	data-testid="admin-error"
>
	<div
		class="w-full max-w-[460px] rounded-dialog border border-border bg-surface p-7 text-center shadow-[0_12px_32px_rgba(59,37,41,0.08)]"
		role="alert"
	>
		<Icon name="cloud_off_outlined" size={48} class="mx-auto text-muted" />
		<h1 class="mt-4 font-display text-headline-sm font-semibold text-ink">{title}</h1>
		<p class="mt-2 text-body-lg text-ink">{message}</p>
		{#if detail.trim() !== '' && detail.trim() !== message.trim()}
			<details class="mt-3 text-left text-body-sm text-muted">
				<summary class="mx-auto w-fit cursor-pointer py-2">Detalle técnico</summary>
				<p class="mt-1 break-words">{detail}</p>
			</details>
		{/if}
		{#if onretry || onsecondary}
			<div class="mt-[22px] flex flex-col items-center justify-center gap-2 sm:flex-row">
				{#if onretry}
					<button
						type="button"
						class="inline-flex min-h-12 items-center gap-2 rounded-pill border-[1.2px] border-field-edge px-[22px] font-semibold text-ink hover:bg-pink-soft"
						onclick={onretry}
					>
						<Icon name="refresh_rounded" size={18} />Reintentar
					</button>
				{/if}
				{#if onsecondary && secondaryLabel}
					<button
						type="button"
						class="inline-flex min-h-12 items-center gap-2 rounded-pill px-[22px] font-semibold text-rose-deep hover:bg-pink-soft"
						onclick={onsecondary}
					>
						{secondaryLabel}
					</button>
				{/if}
			</div>
		{/if}
	</div>
</div>
