<script lang="ts">
	import Icon from './Icon.svelte';
	import { normalizedWhatsappNumber } from '#lib/catalog/settings.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import type { LegalSection } from '#lib/legal/docs.ts';
	import { openLegal } from '#lib/ui/legal.svelte.ts';

	const whatsappHref = $derived.by(() => {
		const number = catalogStore.catalog
			? normalizedWhatsappNumber(catalogStore.catalog.settings)
			: '51956744914';
		const text = encodeURIComponent('¡Hola Expresiones! Quisiera información sobre sus productos.');
		return `https://wa.me/${number}?text=${text}`;
	});

	// Como en Flutter, cada documento se abre como diálogo sobre la pantalla actual.
	const policies: { label: string; href: string; section: LegalSection }[] = [
		{ label: 'Términos y condiciones', href: '/terminos', section: 'terms' },
		{ label: 'Política de privacidad', href: '/privacidad', section: 'privacy' },
		{ label: 'Políticas de entrega y devolución', href: '/entrega-devolucion', section: 'refunds' },
		{ label: 'Política de cookies', href: '/cookies', section: 'cookies' },
		{ label: 'Libro de reclamaciones', href: '/libro-de-reclamaciones', section: 'claims' }
	];
	const socials = [
		{ id: 'facebook', label: 'Facebook: Expresiones', href: 'https://www.facebook.com/profile.php?id=61574939932181' },
		{ id: 'instagram', label: 'Instagram: @expreciones_eternas', href: 'https://www.instagram.com/expreciones_eternas' },
		{ id: 'tiktok', label: 'TikTok: @expresiones_eternas', href: 'https://www.tiktok.com/@expresiones_eternas' }
	];
	const payments = [
		{ name: 'Yape', src: '/images/payments/yape_sq.webp' },
		{ name: 'Plin', src: '/images/payments/plin_sq.webp' },
		{ name: 'Interbank', src: '/images/payments/interbank_sq.webp' }
	];
</script>

<footer class="footer border-t border-footer-divider bg-footer" data-testid="store-footer">
	<div class="mx-auto max-w-storefront px-5 pt-[38px] pb-[36px]">
		<div class="footer-grid">
			<section class="footer-brand" aria-label="Expresiones">
				<img
					src="/images/brand/logo-horizontal.webp"
					alt="Expresiones Eternas"
					height="201"
					width="1034"
					loading="lazy"
					class="h-9 w-auto object-contain object-left"
				/>
				<p class="mt-3 text-[13px] leading-[1.5] text-ink/78">
					Taller artesanal de rosas eternas, ramos de listón y materiales de alta calidad para
					manualidades y emprendedores en Huancayo. Envíos locales y a todo el Perú.
				</p>
				<div class="mt-4 flex gap-[10px]">
					{#each socials as social (social.id)}
						<a
							href={social.href}
							target="_blank"
							rel="noopener noreferrer"
							title={social.label}
							aria-label={social.label}
							class="flex h-9 w-9 items-center justify-center rounded-full border border-footer-divider bg-surface transition-colors hover:bg-pink-soft"
						>
							<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
								{#if social.id === 'facebook'}
									<path
										d="M13.5 22V12.8h2.9l.4-3.4h-3.3V7.3c0-.95.3-1.6 1.7-1.6h1.7v-3c-.3-.05-1.3-.15-2.5-.15-2.5 0-4.2 1.5-4.2 4.25V9.4H7.3v3.4h2.9V22z"
									/>
								{:else if social.id === 'instagram'}
									<g fill="none" stroke="currentColor" stroke-width="2.64" stroke-linecap="round">
										<rect x="1.92" y="1.92" width="20.16" height="20.16" rx="6.24" />
										<circle cx="12" cy="12" r="5.28" />
									</g>
									<circle cx="17.28" cy="6.72" r="1.56" />
								{:else}
									<path
										d="M19.3 7.4c-1.1 0-2.1-.6-2.8-1.4-.7-.8-1.1-1.8-1.2-3h-3v12.8c-.1 1.5-1.3 2.7-2.8 2.7-1.6 0-2.8-1.3-2.8-2.9 0-1.5 1.3-2.8 2.8-2.8.4 0 .8.1 1.1.3V10c-.4-.1-.8-.2-1.1-.2-3.2 0-5.8 2.6-5.8 5.8 0 3.2 2.6 5.8 5.8 5.8 3.1 0 5.7-2.5 5.8-5.6V9.9c1.4 1 3.1 1.5 4.9 1.5v-3c-.3 0-.6 0-.9-1z"
									/>
								{/if}
							</svg>
						</a>
					{/each}
				</div>
			</section>

			<section class="footer-policies">
				<h2 class="text-[13.5px] font-bold tracking-[0.2px] text-pink-strong">Políticas</h2>
				<ul class="mt-3 flex flex-col gap-2">
					{#each policies as policy (policy.href)}
						<li>
							<a
								href={policy.href}
								class="block rounded-md py-[2px] text-[13px] font-medium text-ink/88 hover:underline"
								onclick={(event) => {
									event.preventDefault();
									openLegal(policy.section);
								}}
							>
								{policy.label}
							</a>
						</li>
					{/each}
				</ul>
			</section>

			<section class="footer-info">
				<h2 class="text-[13.5px] font-bold tracking-[0.2px] text-pink-strong">Información</h2>
				<ul class="mt-3 flex flex-col gap-[9px] text-[13px] leading-[1.35] text-ink/85">
					<li class="flex items-start gap-2">
						<Icon name="location_on_outlined" size={16} class="mt-px text-ink" />
						<span>Recojo en tienda · Huancayo</span>
					</li>
					<li>
						<a href={whatsappHref} target="_blank" rel="noopener noreferrer" class="flex items-start gap-2 rounded-md py-[2px] font-semibold">
							<Icon name="phone_outlined" size={16} class="mt-px text-ink" />
							<span>+51 956 744 914 (WhatsApp)</span>
						</a>
					</li>
					<li class="flex items-start gap-2">
						<Icon name="schedule_outlined" size={16} class="mt-px text-ink" />
						<span>Lun a Sáb: 11:00 AM - 5:00 PM</span>
					</li>
					<li class="flex items-start gap-2">
						<Icon name="local_shipping_outlined" size={16} class="mt-px text-ink" />
						<span>Envíos a todo el Perú vía Shalom</span>
					</li>
				</ul>
			</section>

			<section class="footer-payments">
				<h2 class="text-[13.5px] font-bold tracking-[0.2px] text-pink-strong">Formas de pago</h2>
				<ul class="mt-[10px] flex flex-wrap items-center gap-[6px] md:gap-2">
					{#each payments as payment (payment.name)}
						<li
							class="h-[22px] w-[22px] overflow-hidden rounded-[7px] border border-footer-divider bg-surface shadow-[0_1px_4px_#80523714] md:h-7 md:w-7"
							title={payment.name}
						>
							<img src={payment.src} alt={payment.name} width="28" height="28" loading="lazy" class="h-full w-full rounded-md object-cover" />
						</li>
					{/each}
				</ul>
			</section>
		</div>
	</div>
</footer>

<style>
	.footer {
		container-type: inline-size;
		/* Espacio de la barra flotante dentro del propio pie: el fondo rosado llega hasta abajo. */
		padding-bottom: calc(var(--dock-space, 0px) + env(safe-area-inset-bottom));
	}
	.footer-grid {
		display: grid;
		grid-template-columns: 1fr;
		row-gap: 24px;
	}
	.footer-brand {
		padding-bottom: 2px;
	}
	/* 720–1039 px de ancho útil: dos filas de dos bloques. */
	@container (min-width: 760px) {
		.footer-grid {
			grid-template-columns: 1fr 1fr;
			column-gap: 28px;
			row-gap: 28px;
		}
		.footer-brand {
			padding-bottom: 0;
		}
	}
	/* >= 1040 px de ancho útil: una fila 4:3:3:3 con separaciones de 32, 28 y 28. */
	@container (min-width: 1080px) {
		.footer-grid {
			grid-template-columns: 4fr 32px 3fr 28px 3fr 28px 3fr;
			column-gap: 0;
		}
		.footer-brand {
			grid-column: 1;
		}
		.footer-policies {
			grid-column: 3;
		}
		.footer-info {
			grid-column: 5;
		}
		.footer-payments {
			grid-column: 7;
		}
	}
</style>
