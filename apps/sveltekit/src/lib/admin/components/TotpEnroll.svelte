<script lang="ts">
	import { onMount } from 'svelte';
	import AuthCard from './AuthCard.svelte';
	import Field from './Field.svelte';
	import Spinner from './Spinner.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import { groupSecret, mfaErrorMessage, validTotp } from '../access.ts';
	import { errorKind } from '../errors.ts';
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
	let uri = $state<string | null>(null);
	let form: HTMLFormElement | undefined = $state();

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
			uri = enrolled.data.totp.uri ?? null;
		} catch (caught) {
			const network = errorKind(caught) === 'network' || /fetch|network|socket/i.test(String(caught instanceof Error ? caught.message : caught));
			error = network
				? 'No se pudo preparar el autenticador. Revisa tu conexión y vuelve a intentarlo.'
				: 'No se pudo preparar el autenticador. Reintenta en unos segundos.';
		} finally {
			loading = false;
		}
	}

	function focusCode(select: boolean) {
		const input = form?.querySelector<HTMLInputElement>('[data-testid="totp-code"]');
		input?.focus();
		if (select) input?.select();
	}

	async function verify() {
		if (verifying || !factorId) return;
		fieldError = validTotp(code) ? null : 'Ingresa el código de 6 dígitos.';
		if (fieldError) {
			await Promise.resolve();
			focusCode(false);
			return;
		}
		verifying = true;
		error = null;
		try {
			const result = await client.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
			if (result.error) error = mfaErrorMessage(result.error);
			else onverified();
		} catch (caught) {
			error = mfaErrorMessage(caught);
		} finally {
			verifying = false;
		}
		if (error) {
			await Promise.resolve();
			focusCode(true);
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
		<h1 class="font-display text-headline-md font-semibold text-ink">Configurar verificación en dos pasos</h1>
		<p class="mt-2 text-body-md text-muted">Necesitas una app autenticadora, como Google Authenticator, Microsoft Authenticator o Bitwarden. Si estás en el celular, toca el botón. Si usas la computadora, escanea el código.</p>
		<div class="mt-5">
			{#if loading}
				<div class="p-8"><Spinner size={36} /></div>
			{:else if error && !factorId}
				<p class="text-error" role="alert">{error}</p>
				<div class="mt-4 flex flex-col-reverse gap-3 min-[400px]:flex-row min-[400px]:justify-center">
					<button type="button" class="min-h-[50px] rounded-pill border-[1.2px] border-field-edge px-[22px] font-semibold text-ink hover:bg-pink-soft" onclick={onsignout}>Cerrar sesión</button>
					<button type="button" class="btn-filled" onclick={() => void start()}>Reintentar</button>
				</div>
			{:else}
				{#if uri}
					<a href={uri} class="btn-filled lg:hidden" data-testid="totp-open-app">Abrir en mi app autenticadora</a>
				{/if}
				{#if qr}
					<div class="mx-auto mt-4 inline-block rounded-card border border-border bg-white p-3 max-[430px]:p-2">
						<img src={qr} alt="Código QR para la aplicación autenticadora" class="h-[190px] w-[190px] max-[430px]:h-[140px] max-[430px]:w-[140px]" width="190" height="190" data-testid="totp-qr" />
					</div>
				{/if}
				{#if secret}
					<p class="mt-[14px] text-body-sm">O escribe esta clave en tu aplicación:</p>
					<div class="mt-[6px] inline-flex max-w-full items-center gap-2 rounded-input bg-pink-soft px-3 py-[6px]">
						<code class="min-w-0 flex-1 font-mono font-bold tabular-nums tracking-[1.2px] break-words select-all" data-testid="totp-secret" aria-label="Clave {secret}">{groupSecret(secret)}</code>
						<button type="button" class="flex h-11 w-11 items-center justify-center" title="Copiar clave" aria-label="Copiar clave" data-testid="totp-copy" onclick={() => void copy()}>
							<Icon name="copy_rounded" size={18} />
						</button>
					</div>
				{/if}
				<form
					bind:this={form}
					novalidate
					class="mt-5 text-left"
					onsubmit={(event) => {
						event.preventDefault();
						void verify();
					}}
				>
					<fieldset disabled={verifying} class="m-0 min-w-0 border-0 p-0">
						<Field label="Código de 6 dígitos" icon="pin_outlined" inputmode="numeric" digits autocomplete="one-time-code" name="code" maxlength={6} placeholder="000000" center large bind:value={code} error={fieldError} testid="totp-code" />
					</fieldset>
					{#if error}<p class="mt-3 text-center text-error" role="alert">{error}</p>{/if}
					<div class="mt-5 flex flex-col-reverse gap-3 min-[400px]:flex-row">
						<button type="button" class="min-h-[50px] flex-1 rounded-pill border-[1.2px] border-field-edge font-semibold text-ink hover:bg-pink-soft" onclick={onsignout}>Cerrar sesión</button>
						<button type="submit" aria-label={verifying ? undefined : 'Activar y entrar'} class="btn-filled flex-1 disabled:bg-border disabled:text-muted" disabled={verifying}>{#if verifying}<Spinner light />Verificando…{:else}Activar{/if}</button>
					</div>
				</form>
			{/if}
		</div>
	</div>
</AuthCard>
