<script lang="ts">
	import AuthCard from './AuthCard.svelte';
	import Field from './Field.svelte';
	import Spinner from './Spinner.svelte';
	import { mfaErrorMessage, rateLimiter, validTotp } from '../access.ts';
	import type { SupabaseClient } from '@supabase/supabase-js';

	interface Props {
		client: SupabaseClient;
		factorId: string;
		onverified: () => void;
		onsignout: () => void;
	}
	let { client, factorId, onverified, onsignout }: Props = $props();
	let code = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	let fieldError = $state<string | null>(null);

	let form: HTMLFormElement | undefined = $state();
	let lockLeft = $state(0);

	$effect(() => {
		if (lockLeft <= 0) return;
		const timer = setInterval(() => {
			lockLeft = rateLimiter.secondsUntilFree('admin_mfa_verify', 5, 60_000);
			if (lockLeft <= 0) {
				error = null;
				clearInterval(timer);
			}
		}, 1000);
		return () => clearInterval(timer);
	});

	function focusCode(select: boolean) {
		const input = form?.querySelector<HTMLInputElement>('[data-testid="totp-code"]');
		input?.focus();
		if (select) input?.select();
	}

	async function verify() {
		if (busy || lockLeft > 0) return;
		fieldError = validTotp(code) ? null : 'Ingresa los 6 dígitos de tu app autenticadora.';
		if (fieldError) {
			await Promise.resolve();
			focusCode(false);
			return;
		}
		busy = true;
		error = null;
		try {
			rateLimiter.enforce('admin_mfa_verify', 5, 60_000, 'Demasiados intentos.');
			const { error: authError } = await client.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
			if (authError) error = mfaErrorMessage(authError);
			else onverified();
		} catch (caught) {
			const wait = rateLimiter.secondsUntilFree('admin_mfa_verify', 5, 60_000);
			if (wait > 0 && caught instanceof Error && caught.message === 'Demasiados intentos.') {
				lockLeft = wait;
				error = 'Demasiados intentos con el código. Espera un minuto antes de reintentar.';
			} else error = mfaErrorMessage(caught);
		} finally {
			busy = false;
		}
		if (error) {
			await Promise.resolve();
			focusCode(true);
		}
	}
</script>

<AuthCard maxWidth={420} testid="admin-totp-challenge">
	<form
		bind:this={form}
		novalidate
		class="text-center"
		onsubmit={(event) => {
			event.preventDefault();
			void verify();
		}}
	>
		<h1 class="font-display text-headline-md font-semibold text-ink">Verificación en dos pasos</h1>
		<p class="mt-2 text-body-lg text-muted">Escribe el código de 6 dígitos de tu app autenticadora.</p>
		<fieldset disabled={busy} class="m-0 mt-6 min-w-0 border-0 p-0 text-left">
			<Field label="Código de 6 dígitos" icon="pin_outlined" inputmode="numeric" digits autocomplete="one-time-code" name="code" maxlength={6} placeholder="000000" center large bind:value={code} error={fieldError} testid="totp-code" autofocus />
		</fieldset>
		{#if error}<p class="mt-[14px] text-error" role="alert">{error}{#if lockLeft > 0} <span class="tabular-nums">({lockLeft} s)</span>{/if}</p>{/if}
		<div class="mt-6 flex flex-col-reverse gap-3 min-[400px]:flex-row">
			<button type="button" class="min-h-[50px] flex-1 rounded-pill border-[1.2px] border-field-edge font-semibold text-ink hover:bg-pink-soft" onclick={onsignout}>Cerrar sesión</button>
			<button type="submit" class="btn-filled flex-1 disabled:bg-border disabled:text-muted" disabled={busy || lockLeft > 0}>{#if busy}<Spinner light />Verificando…{:else}Ingresar{/if}</button>
		</div>
	</form>
</AuthCard>
