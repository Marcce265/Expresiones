<script lang="ts">
	import { onMount } from 'svelte';
	import AuthCard from './AuthCard.svelte';
	import Field from './Field.svelte';
	import Spinner from './Spinner.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import { validTotp } from '../access.ts';
	import type { SupabaseClient } from '@supabase/supabase-js';

	interface Props {
		client: SupabaseClient;
		onverified: () => void;
		onsignout: () => void;
	}
	let { client, onverified, onsignout }: Props = $props();
	let loading = $state(true);
	let verifying = $state(false);
	let error = $state<string | null>(null);
	let fieldError = $state<string | null>(null);
	let factorId = $state<string | null>(null);
	let secret = $state<string | null>(null);
	let qr = $state<string | null>(null);
	let code = $state('');

	/** `_startEnrollment`: borra factores a medio inscribir y crea uno nuevo. */
	async function start() {
		loading = true;
		error = null;
		try {
			const listed = await client.auth.mfa.listFactors();
			if (listed.error) throw listed.error;
			for (const factor of listed.data.all.filter((item) => item.factor_type === 'totp' && item.status === 'unverified')) {
				await client.auth.mfa.unenroll({ factorId: factor.id });
			}
			const enrolled = await client.auth.mfa.enroll({ factorType: 'totp', issuer: 'Expresiones', friendlyName: 'Expresiones' });
			if (enrolled.error) throw enrolled.error;
			factorId = enrolled.data.id;
			secret = enrolled.data.totp.secret;
			qr = enrolled.data.totp.qr_code;
		} catch (caught) {
			const network = /fetch|network|socket/i.test(String(caught instanceof Error ? caught.message : caught));
			error = network
				? 'No se pudo preparar el autenticador. Revisa tu conexión y vuelve a intentarlo.'
				: 'No se pudo preparar el autenticador. Reintenta en unos segundos.';
		} finally {
			loading = false;
		}
	}

	async function verify() {
		fieldError = validTotp(code) ? null : 'Ingresa el código de 6 dígitos.';
		if (fieldError || verifying || !factorId) return;
		verifying = true;
		error = null;
		try {
			const result = await client.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
			if (result.error) error = 'Código de verificación incorrecto o expirado.';
			else onverified();
		} catch (caught) {
			error = `Error de verificación: ${caught}`;
		} finally {
			verifying = false;
		}
	}

	async function copy() {
		if (!secret) return;
		try {
			await navigator.clipboard.writeText(secret);
		} catch {
			// Sin portapapeles: el texto sigue seleccionable.
		}
		notices.show('Clave secreta copiada.', { style: 'snack' });
	}

	onMount(() => void start());
</script>

<AuthCard maxWidth={480} testid="admin-totp-enroll">
	<div class="text-center">
		<Icon name="security_rounded" size={54} class="mx-auto" />
		<h1 class="mt-4 font-display text-headline-md">Configurar verificación en dos pasos</h1>
		<p class="mt-2 text-body-md">Escanea este código con tu aplicación autenticadora (Google Authenticator, Microsoft Authenticator o Bitwarden).</p>
		<div class="mt-5">
			{#if loading}
				<div class="p-8"><Spinner size={36} /></div>
			{:else if error && !factorId}
				<p class="text-error">{error}</p>
				<div class="mt-4 flex flex-wrap justify-center gap-3">
					<button type="button" class="min-h-12 rounded-pill border-[1.2px] border-border px-[22px] font-semibold" onclick={onsignout}>Cerrar sesión</button>
					<button type="button" class="btn-filled" onclick={() => void start()}>Reintentar</button>
				</div>
			{:else}
				{#if qr}
					<div class="mx-auto inline-block rounded-[12px] border border-border bg-white p-3">
						<img src={qr} alt="Código QR para la aplicación autenticadora" width="190" height="190" data-testid="totp-qr" />
					</div>
				{/if}
				{#if secret}
					<p class="mt-[14px] text-body-sm">O escribe esta clave secreta en tu aplicación:</p>
					<div class="mt-[6px] inline-flex max-w-full items-center gap-2 rounded-[8px] bg-canvas px-3 py-[6px]">
						<code class="min-w-0 flex-1 font-mono font-bold tracking-[1.2px] break-all select-all" data-testid="totp-secret">{secret}</code>
						<button type="button" class="flex h-9 w-9 items-center justify-center" title="Copiar clave" aria-label="Copiar clave" onclick={() => void copy()}>
							<Icon name="copy_rounded" size={18} />
						</button>
					</div>
				{/if}
				<form
					novalidate
					class="mt-5 text-left"
					onsubmit={(event) => {
						event.preventDefault();
						void verify();
					}}
				>
					<Field label="Código de 6 dígitos" icon="pin_outlined" inputmode="numeric" maxlength={6} placeholder="000000" center large bind:value={code} error={fieldError} testid="totp-code" onenter={() => void verify()} />
					{#if error}<p class="mt-3 text-center text-error" role="alert">{error}</p>{/if}
					<div class="mt-5 flex gap-3">
						<button type="button" class="min-h-12 flex-1 rounded-pill border-[1.2px] border-border font-semibold" onclick={onsignout}>Cerrar sesión</button>
						<button type="submit" class="btn-filled flex-1 disabled:bg-border disabled:text-muted" disabled={verifying}>{#if verifying}<Spinner light />{:else}Activar y entrar{/if}</button>
					</div>
				</form>
			{/if}
		</div>
	</div>
</AuthCard>
