<script lang="ts">
	import { normalizedWhatsappNumber } from '#lib/catalog/settings.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import type { LegalSection } from '#lib/legal/docs.ts';
	import { openLegal } from '#lib/ui/legal.svelte.ts';

	const number = $derived(catalogStore.catalog ? normalizedWhatsappNumber(catalogStore.catalog.settings) : '51956744914');
	const whatsappHref = $derived(
		`https://wa.me/${number}?text=${encodeURIComponent('¡Hola Expresiones! Quisiera información sobre sus productos.')}`
	);
	const phone = $derived(number.replace(/^51(\d{3})(\d{3})(\d{3})$/, '+51 $1 $2 $3'));

	// Cada documento se abre como diálogo sobre la pantalla actual; con Ctrl o clic medio, en su página.
	const policies: { label: string; href: string; section: LegalSection }[] = [
		{ label: 'Términos y condiciones', href: '/terminos', section: 'terms' },
		{ label: 'Política de privacidad', href: '/privacidad', section: 'privacy' },
		{ label: 'Entrega y devolución', href: '/entrega-devolucion', section: 'refunds' },
		{ label: 'Política de cookies', href: '/cookies', section: 'cookies' },
		{ label: 'Libro de reclamaciones', href: '/libro-de-reclamaciones', section: 'claims' }
	];
	const socials = [
		{ label: 'TikTok', href: 'https://www.tiktok.com/@expresiones_eternas' },
		{ label: 'Instagram', href: 'https://www.instagram.com/expreciones_eternas' },
		{ label: 'Facebook', href: 'https://www.facebook.com/profile.php?id=61574939932181' }
	];
	const payments = [
		{ name: 'Yape', src: '/images/payments/yape_sq.webp' },
		{ name: 'Plin', src: '/images/payments/plin_sq.webp' },
		{ name: 'Interbank', src: '/images/payments/interbank_sq.webp' }
	];
</script>

<footer data-testid="store-footer">
	<div class="alto">
		<img class="logo" src="/images/brand/logo-horizontal.webp" alt="Expresiones Eternas" width="1034" height="201" loading="lazy" />
		<p class="frase">Materiales para crear y <em>expresar más</em></p>
		<a class="boton" href={whatsappHref} target="_blank" rel="noopener noreferrer">Escríbenos por WhatsApp</a>
	</div>
	<div class="g">
		<section>
			<h2>Visítanos</h2>
			<ul>
				<li>Recojo en tienda, Huancayo</li>
				<li>Lunes a sábado, 11 a. m. a 5 p. m.</li>
				<li>Envíos a todo el Perú por Shalom</li>
				<li><a href={whatsappHref} target="_blank" rel="noopener noreferrer">{phone}</a></li>
			</ul>
		</section>
		<section>
			<h2>Síguenos</h2>
			<ul>
				{#each socials as social (social.label)}
					<li><a href={social.href} target="_blank" rel="noopener noreferrer">{social.label}</a></li>
				{/each}
			</ul>
		</section>
		<section>
			<h2>Políticas</h2>
			<ul>
				{#each policies as policy (policy.href)}
					<li>
						<a
							href={policy.href}
							onclick={(event) => {
								if (event.ctrlKey || event.metaKey || event.shiftKey) return;
								event.preventDefault();
								openLegal(policy.section);
							}}>{policy.label}</a
						>
					</li>
				{/each}
			</ul>
		</section>
		<section>
			<h2>Formas de pago</h2>
			<ul class="pagos">
				{#each payments as payment (payment.name)}
					<li><img src={payment.src} alt={payment.name} title={payment.name} width="38" height="38" loading="lazy" /></li>
				{/each}
			</ul>
		</section>
	</div>
</footer>

<style>
	footer {
		margin: 72px var(--lado) calc(16px + env(safe-area-inset-bottom));
		padding: 44px;
		border-radius: var(--r);
		background: #f9dde3;
	}
	.alto {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: end;
		gap: 18px 30px;
		margin-bottom: 40px;
		padding-bottom: 36px;
		border-bottom: 1px solid #b23a5b2e;
	}
	.logo {
		grid-column: 1 / -1;
		width: auto;
		height: 46px;
	}
	.frase {
		font: 650 clamp(28px, 3.2vw, 44px) / 1.1 var(--font-display);
		letter-spacing: -0.02em;
		text-wrap: balance;
	}
	em {
		color: var(--vino);
	}
	.g {
		display: grid;
		grid-template-columns: 1.6fr 1fr 1.2fr 1fr;
		gap: 36px;
	}
	h2 {
		margin-bottom: 8px;
		font-size: 16px;
		font-weight: 800;
		color: var(--vino2);
	}
	li:not(:has(a, img)) {
		padding: 5px 0;
	}
	li a {
		display: inline-flex;
		align-items: center;
		min-height: 36px;
	}
	.pagos {
		display: flex;
		gap: 10px;
		padding-top: 4px;
	}
	.pagos img {
		border-radius: 12px;
	}
	@media (hover: hover) {
		li a:hover {
			color: var(--vino2);
			text-decoration: underline;
			text-underline-offset: 4px;
		}
	}
	@media (max-width: 1080px) {
		.g {
			grid-template-columns: 1fr 1fr;
		}
	}
	@media (max-width: 760px) {
		footer {
			margin-top: 48px;
			margin-bottom: calc(12px + var(--piso, 0px) + env(safe-area-inset-bottom));
			padding: 30px 22px;
		}
		.alto {
			grid-template-columns: 1fr;
			justify-items: start;
			margin-bottom: 28px;
			padding-bottom: 28px;
		}
		.logo {
			width: min(100%, 236px);
			height: auto;
		}
		.g {
			gap: 28px 18px;
		}
		.g > :first-child {
			grid-column: 1 / -1;
		}
	}
</style>
