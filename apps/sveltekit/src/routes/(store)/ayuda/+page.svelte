<script lang="ts">
	import Trazo from '#lib/components/Trazo.svelte';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { emptySettings, helpFaqBody, helpFaqTitle, settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { tour } from '#lib/ui/tour.svelte.ts';

	/** Acceso administrativo: el original abre el portal de administración (`_openAdminPortal`). */
	const ADMIN_URL = '/admin';
	const settings = $derived(catalogStore.catalog?.settings ?? emptySettings);
	const text = (key: string): string => settingsText(settings, key);

	// Sin pagos simulados: cinco preguntas y la primera con el texto de «cotización».
	const items = $derived<{ title: string; body: string }[]>([
		{
			title: text(helpFaqTitle(1)),
			body: 'Elige productos y cantidades. La tienda calcula el subtotal y prepara tu cotización.'
		},
		{ title: text(helpFaqTitle(2)), body: text(helpFaqBody(2)) },
		{ title: text(helpFaqTitle(3)), body: text(helpFaqBody(3)) },
		{ title: text(helpFaqTitle(4)), body: text(helpFaqBody(4)) },
		{ title: text(helpFaqTitle(5)), body: text(helpFaqBody(5)) }
	]);
	let open = $state<Record<number, boolean>>({});
</script>

<svelte:head>
	<title>Ayuda: pedidos, pagos y envíos · Expresiones Eternas</title>
</svelte:head>

<div class="pagina">
	<div class="cab tarjeta">
		<div>
			<p class="apunte">{text(StorefrontText.helpEyebrow)}</p>
			<h1 class="titulo">{text(StorefrontText.helpTitle)}</h1>
			<p class="bajada">{text(StorefrontText.helpBody)}</p>
			<button type="button" class="boton hueco" data-testid="help-guide" onclick={() => tour.start()}>Ver la guía de Jashy</button>
		</div>
		<img src="/images/jashy_chibi_question.webp" alt="Jashy, asistente de Expresiones" width="260" height="260" />
	</div>

	<div class="cols">
		<ul data-testid="faq-list">
			{#each items as item, id (item.title)}
				<li data-testid="faq-card">
					<h2>
						<button type="button" aria-expanded={open[id] === true} aria-controls={`faq-${id}`} onclick={() => (open[id] = !open[id])}>
							{item.title}<span class={[open[id] && 'si']}><Trazo name="abajo" size={20} /></span>
						</button>
					</h2>
					<div id={`faq-${id}`} class="resp" hidden={!open[id]}><p>{item.body}</p></div>
				</li>
			{/each}
		</ul>
		<aside>
			<h2 class="subtitulo">No necesitas crear una cuenta</h2>
			<p>Puedes explorar, calcular cantidades y preparar tu cotización sin iniciar sesión.</p>
			<a href="/privacidad" class="enl" data-testid="help-privacy">{text(StorefrontText.helpPrivacyButton)}</a>
		</aside>
	</div>

	<p class="admin">
		<a
			href={ADMIN_URL}
			class="enl"
			aria-label="Acceso exclusivo para la administración de Expresiones"
			data-testid="admin-login"
			data-sveltekit-reload
			data-sveltekit-preload-data="off">Iniciar sesión administrativa</a
		>
	</p>
</div>

<style>
	.cab {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 40px;
		padding: clamp(24px, 4vw, 56px);
		overflow: hidden;
		background: #f9dde3;
	}
	.bajada {
		max-width: 46ch;
		margin: 14px 0 26px;
		font-size: 19px;
	}
	img {
		width: clamp(150px, 20vw, 260px);
		height: auto;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1.7fr) minmax(260px, 1fr);
		align-items: start;
		gap: 14px;
		margin-top: 14px;
	}
	ul {
		display: grid;
		gap: 10px;
	}
	li {
		padding: 0 20px;
		border-radius: 24px;
		background: var(--marfil);
		box-shadow: var(--sombra);
	}
	li h2 {
		font-size: 17px;
	}
	li button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 18px;
		width: 100%;
		min-height: 68px;
		padding: 10px 4px;
		text-align: left;
	}
	li span {
		color: var(--vino);
		transition: transform 0.2s var(--sale);
	}
	.si {
		transform: rotate(180deg);
	}
	.resp p {
		max-width: 62ch;
		padding: 0 44px 22px 4px;
		animation: store-sube 0.22s var(--sale);
	}
	aside {
		padding: 28px;
		border-radius: var(--r);
		background: #ddecdb;
	}
	aside p {
		margin: 8px 0 10px;
	}
	.admin {
		margin-top: 56px;
		text-align: center;
		font-size: 15px;
		color: var(--suave);
	}
	@media (hover: hover) {
		li button:hover {
			color: var(--vino);
		}
	}
	@media (max-width: 760px) {
		.cab {
			align-items: end;
			gap: 0;
			padding: 24px 20px;
		}
		img {
			width: 104px;
			margin: 0 -8px 0 -40px;
		}
		.cols {
			grid-template-columns: minmax(0, 1fr);
			margin-top: 10px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.resp p {
			animation: none;
		}
		li span {
			transition: none;
		}
	}
</style>
