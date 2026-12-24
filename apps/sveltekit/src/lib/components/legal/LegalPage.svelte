<script lang="ts">
	import LegalDocument from './LegalDocument.svelte';
	import { checkoutStore } from '#lib/checkout/store.svelte.ts';
	import { legalLabels, type LegalSection } from '#lib/legal/docs.ts';
	import { goBack } from '#lib/ui/history.svelte.ts';

	interface Props {
		section: LegalSection;
		/** Privacidad desde Ayuda: pantalla completa con borrado de datos y acceso administrativo. */
		full?: boolean;
	}
	let { section, full = false }: Props = $props();
</script>

<svelte:head>
	<title>{legalLabels[section]} · Expresiones</title>
</svelte:head>

<div class="pagina">
	<LegalDocument {section} onBack={() => goBack(full ? '/ayuda' : '/')} onClear={full ? () => checkoutStore.clearLocalData() : undefined} showAdminLogin={full} />
</div>
