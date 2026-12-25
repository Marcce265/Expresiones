import { defaultPickupLocation } from '#lib/catalog/settings.ts';
import { siteUrl } from '#lib/config/site.ts';
import { business } from '#lib/legal/business.ts';
import { socials } from '#lib/config/redes.ts';

/** Con las palabras que la gente escribe en Google: «materiales para flores eternas», «limpiapipas», «papel coreano»… */
export const brand = business.tradeName;
export const homeTitle = `Materiales para flores eternas en Huancayo · ${brand}`;
export const homeDescription =
	'Limpiapipas, cinta satinada, papel coreano, coronas y perlas para ramos y flores eternas. Precios por unidad y por mayor. Recojo en Huancayo y envíos a todo el Perú.';
export const catalogDescription =
	'Catálogo con precios de limpiapipas, cintas, papel coreano, coronas y accesorios para flores eternas. Recojo en Huancayo y envíos a todo el Perú por Shalom.';

const storeId = `${siteUrl}/#tienda`;
/** La tienda, tal como la leen los buscadores: solo lo que la web ya muestra. */
export const storeData = {
	'@context': 'https://schema.org',
	'@graph': [
		{
			'@type': 'Store',
			'@id': storeId,
			name: brand,
			alternateName: 'Expresiones',
			description: homeDescription,
			url: `${siteUrl}/`,
			image: `${siteUrl}/images/compartir.jpg`,
			logo: `${siteUrl}/favicon.png`,
			telephone: business.whatsapp,
			currenciesAccepted: 'PEN',
			address: {
				'@type': 'PostalAddress',
				streetAddress: business.address.split(',')[0],
				addressLocality: 'Huancayo',
				addressRegion: 'Junín',
				postalCode: '12001',
				addressCountry: 'PE'
			},
			geo: { '@type': 'GeoCoordinates', latitude: defaultPickupLocation.latitude, longitude: defaultPickupLocation.longitude },
			// El mismo horario que se lee al final de cada página (StoreFooter).
			openingHoursSpecification: {
				'@type': 'OpeningHoursSpecification',
				dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
				opens: '11:00',
				closes: '17:00'
			},
			areaServed: { '@type': 'Country', name: 'Perú' },
			sameAs: socials.map((social) => social.href)
		},
		{ '@type': 'WebSite', '@id': `${siteUrl}/#web`, name: brand, alternateName: 'Expresiones', url: `${siteUrl}/`, inLanguage: 'es-PE', publisher: { '@id': storeId } }
	]
};

/** Datos estructurados listos para `{@html}`: `<` escapado para que ningún texto pueda cerrar la etiqueta. */
export const dataScript = (data: unknown, mark = ''): string =>
	`<script type="application/ld+json"${mark}>${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;
