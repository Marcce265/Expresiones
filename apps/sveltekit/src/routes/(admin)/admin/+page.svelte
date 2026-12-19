<script lang="ts">
	import AdminApp from '#lib/admin/components/AdminApp.svelte';
	import ErrorCard from '#lib/admin/components/ErrorCard.svelte';
	import { supabaseCheck } from '#lib/config/public.ts';
</script>

<!-- `_AdminConfigurationApp`: sin una configuración válida de Supabase no se arranca el panel. -->
{#if supabaseCheck.ok}
	<AdminApp />
{:else}
	<ErrorCard title="Falta conectar Supabase" message={supabaseCheck.message} />
{/if}
