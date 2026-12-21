<script lang="ts">
	import { openLegal } from '#lib/ui/legal.svelte.ts';

	/** `LegalConsentCheckboxes`: dos casillas independientes y desmarcadas por defecto. */
	interface Props {
		termsAccepted: boolean;
		privacyAccepted: boolean;
		showError: boolean;
		onTerms: (checked: boolean) => void;
		onPrivacy: (checked: boolean) => void;
	}
	let { termsAccepted, privacyAccepted, showError, onTerms, onPrivacy }: Props = $props();
	const hasError = $derived(showError && (!termsAccepted || !privacyAccepted));
</script>

{#snippet row(id: string, checked: boolean, label: string, linkText: string, section: 'terms' | 'privacy', change: (checked: boolean) => void)}
	<div class="flex items-start">
		<input {id} type="checkbox" class="cb" {checked} onchange={(event) => change(event.currentTarget.checked)} />
		<div class="min-w-0">
			<label for={id} class="block cursor-pointer py-[3px] text-body-sm leading-[1.35] text-ink">{label}</label>
			<button type="button" class="py-[2px] text-body-sm font-bold text-rose-deep underline" onclick={() => openLegal(section)}>
				{linkText}
			</button>
		</div>
	</div>
{/snippet}

<div
	class={['surface-sunken rounded-[14px] p-[14px]', hasError ? 'outline-2 outline-error' : '']}
	data-testid="consent-box"
	data-invalid={hasError ? '' : undefined}
>
	{@render row('consent-terms', termsAccepted, 'He leído y acepto los Términos y Condiciones *', 'Leer Términos y Condiciones', 'terms', onTerms)}
	<hr class="my-[7px] h-px border-0 bg-[#e6d8cf]" />
	{@render row('consent-privacy', privacyAccepted, 'He leído y acepto la Política de Privacidad (Ley N° 29733) *', 'Leer Política de Privacidad', 'privacy', onPrivacy)}
	{#if hasError}
		<p class="mt-2 text-body-sm font-semibold text-error" role="alert">
			Marca ambas casillas por separado (Términos y Condiciones y Política de Privacidad) para continuar.
		</p>
	{/if}
</div>

<style>
	.cb {
		appearance: none;
		flex-shrink: 0;
		width: 18px;
		height: 18px;
		margin: 5px 14px 0 5px;
		border: 2px solid #785e5e;
		border-radius: 3px;
		background: transparent center / 14px no-repeat;
		cursor: pointer;
	}
	.cb:checked {
		border-color: #b23a5b;
		background-color: #b23a5b;
		background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><path d='M3 8.5l3.2 3.2L13 4.8' fill='none' stroke='white' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/></svg>");
	}
</style>
