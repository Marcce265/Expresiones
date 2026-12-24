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
	<div class="fila">
		<input {id} type="checkbox" {checked} aria-invalid={hasError && !checked ? 'true' : undefined} onchange={(event) => change(event.currentTarget.checked)} />
		<div>
			<label for={id}>{label}</label>
			<button type="button" class="enl" onclick={() => openLegal(section)}>{linkText}</button>
		</div>
	</div>
{/snippet}

<div class={['acepto', hasError && 'error']} data-testid="consent-box" data-invalid={hasError ? '' : undefined}>
	{@render row('consent-terms', termsAccepted, 'He leído y acepto los Términos y Condiciones *', 'Leer Términos y Condiciones', 'terms', onTerms)}
	{@render row('consent-privacy', privacyAccepted, 'He leído y acepto la Política de Privacidad (Ley N° 29733) *', 'Leer Política de Privacidad', 'privacy', onPrivacy)}
	{#if hasError}
		<p class="mal" role="alert">Marca ambas casillas por separado (Términos y Condiciones y Política de Privacidad) para continuar.</p>
	{/if}
</div>

<style>
	.acepto {
		padding: 16px 18px;
		border-radius: var(--r2);
		background: var(--fondo);
	}
	.error {
		box-shadow: inset 0 0 0 1.5px var(--color-error);
	}
	.fila {
		display: grid;
		grid-template-columns: 22px 1fr;
		gap: 12px;
	}
	.fila + .fila {
		margin-top: 8px;
		padding-top: 14px;
		border-top: 1px solid var(--linea);
	}
	input {
		width: 22px;
		height: 22px;
		margin: 1px 0 0;
		cursor: pointer;
	}
	label {
		display: block;
		cursor: pointer;
	}
	.enl {
		min-height: 40px;
		font-size: 15px;
		color: var(--vino);
	}
</style>
