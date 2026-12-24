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

<footer class="oscuro" data-testid="store-footer">
	<p class="frase">Materiales para crear y expresar más</p>
	<a class="boton claro" href={whatsappHref} target="_blank" rel="noopener noreferrer">Escríbenos por WhatsApp</a>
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
	<p class="marca">Expresiones Eternas</p>
</footer>

<style>
	footer {
		padding: 72px var(--lado) calc(34px + env(safe-area-inset-bottom));
		background: var(--hondo);
		color: #f3dfd9;
	}
	.frase {
		margin-bottom: 28px;
		font: 400 clamp(34px, 4.4vw, 66px) / 1.08 var(--font-display);
		letter-spacing: -0.012em;
		color: #fff;
		text-wrap: balance;
	}
	.claro {
		margin-bottom: 64px;
		background: #fff;
		color: var(--hondo);
	}
	.g {
		display: grid;
		grid-template-columns: 1.6fr 1fr 1.2fr 1fr;
		gap: 44px;
	}
	h2 {
		margin-bottom: 8px;
		font-size: 17px;
		font-weight: 500;
		color: #fff;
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
		border-radius: 8px;
	}
	.marca {
		margin-top: 56px;
		padding-top: 26px;
		border-top: 1px solid #f3dfd92e;
		font: 400 25px/1.2 var(--font-display);
		color: #fff;
	}
	@media (hover: hover) {
		.claro:hover {
			background: #f1cf97;
			color: var(--hondo);
		}
		li a:hover {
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
			padding-top: 56px;
		}
		.g {
			gap: 34px 22px;
		}
		.g > :first-child {
			grid-column: 1 / -1;
		}
		.marca {
			margin-top: 40px;
		}
	}
</style>
