<script lang="ts">
	import AuthCard from './AuthCard.svelte';
	import Field from './Field.svelte';
	import Spinner from './Spinner.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { rateLimiter, validTotp } from '../access.ts';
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

	async function verify() {
		fieldError = validTotp(code) ? null : 'Ingresa los 6 dígitos del autenticador.';
		if (fieldError || busy) return;
		busy = true;
		error = null;
		try {
			rateLimiter.enforce('admin_mfa_verify', 5, 60_000, 'Demasiados intentos de código 2FA. Espera un minuto antes de reintentar.');
			const { error: authError } = await client.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
			if (authError) error = 'Código de verificación incorrecto o expirado.';
			else onverified();
		} catch (caught) {
			error = caught instanceof Error && caught.message.startsWith('Demasiados') ? caught.message : `Error de autenticación: ${caught}`;
		} finally {
			busy = false;
		}
	}
</script>

<AuthCard maxWidth={420} testid="admin-totp-challenge">
	<form
		novalidate
		class="text-center"
		onsubmit={(event) => {
			event.preventDefault();
			void verify();
		}}
	>
		<Icon name="shield_outlined" size={54} class="mx-auto" />
		<h1 class="mt-4 font-display text-headline-md">Verificación en dos pasos</h1>
		<p class="mt-2 text-body-lg">Ingresa el código de 6 dígitos que muestra tu app autenticadora.</p>
		<div class="mt-6 text-left">
			<Field label="Código TOTP" icon="pin_outlined" inputmode="numeric" maxlength={6} placeholder="000000" center large bind:value={code} error={fieldError} testid="totp-code" autofocus onenter={() => void verify()} />
		</div>
		{#if error}<p class="mt-[14px] text-error" role="alert">{error}</p>{/if}
		<div class="mt-6 flex gap-3">
			<button type="button" class="min-h-12 flex-1 rounded-pill border-[1.2px] border-border font-semibold" onclick={onsignout}>Cerrar sesión</button>
			<button type="submit" class="btn-filled flex-1 disabled:bg-border disabled:text-muted" disabled={busy}>{#if busy}<Spinner light />{:else}Ingresar{/if}</button>
		</div>
	</form>
</AuthCard>
