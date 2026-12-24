<script lang="ts">
	import './(store)/tienda.css';
	import { page } from '$app/state';

	const missing = $derived(page.status === 404);
</script>

<svelte:head>
	<title>{missing ? 'Página no encontrada' : 'Algo falló'} · Expresiones</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="store perdida" data-testid="error-page">
	<h1 class="titulo">{missing ? 'Esta página ya no está' : 'Algo no cargó bien'}</h1>
	<p>{missing ? 'Puede que el enlace haya cambiado. Tus materiales siguen en el catálogo.' : 'Revisa tu conexión y vuelve a intentarlo. Tu carrito sigue guardado.'}</p>
	<div class="pares">
		<!-- Carga completa: si lo que falló fue el código, así llega de nuevo. -->
		<a class="boton" href={missing ? '/catalogo' : page.url.pathname} data-sveltekit-reload>{missing ? 'Ver productos' : 'Reintentar'}</a>
		<a class="enl" href="/" data-sveltekit-reload>Ir al inicio</a>
	</div>
</main>

<style>
	.perdida {
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 16px;
		padding: 40px 20px;
		text-align: center;
	}
	p {
		max-width: 40ch;
		font-size: 19px;
	}
	.pares {
		justify-content: center;
		margin-top: 12px;
	}
</style>
