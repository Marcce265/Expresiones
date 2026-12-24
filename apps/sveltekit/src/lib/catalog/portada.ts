import { comparableImagePath, resolveHeroImage } from './images';
import { defaultTexts, StorefrontText } from './settings';
import type { StorefrontSettings } from './types';

/**
 * Textos y foto que ya estaban publicados cuando se aprobó el diseño Satín (24/12/2026). Eran de la portada
 * anterior: mientras sigan iguales manda el diseño; en cuanto la dueña los cambia en el panel, manda lo suyo.
 */
const previous: Readonly<Record<string, string>> = {
	[StorefrontText.homeTitle]: 'Encuentra lo que necesitas',
	[StorefrontText.homeSubtitle]: 'Materiales, colores y acabados para crear detalles que expresan más.',
	[StorefrontText.homeHeroImage]: 'site/home/1792885314568000-1000397889.jpg',
	[StorefrontText.homeFeaturedTitle]: 'Más consultados',
};

export interface CustomCover {
	title: string | null;
	subtitle: string | null;
	image: string | null;
	featuredTitle: string | null;
}

/** Lo que la dueña cambió de la portada; `null` = se queda el diseño. */
export function customCover(settings: Pick<StorefrontSettings, 'texts'> | null): CustomCover {
	const own = (key: string): string | null => {
		const value = settings?.texts[key]?.trim() ?? '';
		return value === '' || value === defaultTexts[key] || comparableImagePath(value) === previous[key] ? null : value;
	};
	const image = own(StorefrontText.homeHeroImage);
	return {
		title: own(StorefrontText.homeTitle),
		subtitle: own(StorefrontText.homeSubtitle),
		image: image === null ? null : resolveHeroImage(image),
		featuredTitle: own(StorefrontText.homeFeaturedTitle),
	};
}
