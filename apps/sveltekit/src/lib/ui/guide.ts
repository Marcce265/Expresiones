/** Guía de Jashy: pasos y preferencias de lib/data/guide_preferences.dart y main.dart. */
export const ONBOARDING_SEEN_KEY = 'expresiones.guide.onboarding_seen.v2';
export const ASSISTANT_MUTED_KEY = 'expresiones.guide.assistant_muted.v1';

export type TourResult = 'completed' | 'dismissed' | 'doNotDisturb';

/** Elemento que se resalta: `data-guide="..."` en la navegación o en el botón de Jashy. */
export type TourTarget = 'nav-home' | 'nav-catalog' | 'nav-cart' | 'nav-help' | 'jashy';

export interface TourStep {
	title: string;
	message: string;
	target?: TourTarget;
	image: string;
}

/** `_fullTourSteps` (sin cuentas): 6 pasos. */
export function fullTourSteps(): TourStep[] {
	return [
		{ title: '¡Hola! Soy Jashy', message: 'Te enseñaré cómo cotizar.', image: '/images/jashy_chibi_assistant.webp' },
		{ title: 'Inicio', message: 'Busca materiales aquí.', target: 'nav-home', image: '/images/jashy_chibi_assistant.webp' },
		{
			title: 'Catálogo',
			message: 'Mira productos, colores y precios. Precio por volumen: docena, medio cajón o cajón completo.',
			target: 'nav-catalog',
			image: '/images/jashy_chibi_book.webp'
		},
		{ title: 'Carrito', message: 'Revisa productos y cantidades.', target: 'nav-cart', image: '/images/jashy_chibi_writing.webp' },
		{
			title: 'Ayuda',
			message: 'Encuentra respuestas o escríbenos.',
			target: 'nav-help',
			image: '/images/jashy_chibi_question.webp'
		},
		{ title: 'Aquí estaré', message: 'Tócame cuando necesites ayuda.', target: 'jashy', image: '/images/jashy_chibi_bouquet.webp' }
	];
}

type Reader = Pick<Storage, 'getItem'>;
type Writer = Pick<Storage, 'setItem' | 'removeItem'>;

/** `shouldShowOnboarding`: la guía completa sale una sola vez por navegador. */
export function shouldShowOnboarding(storage: Reader | null): boolean {
	try {
		return storage?.getItem(ONBOARDING_SEEN_KEY) !== 'true';
	} catch {
		return false;
	}
}

export function isAssistantMuted(storage: Reader | null): boolean {
	try {
		return storage?.getItem(ASSISTANT_MUTED_KEY) === 'true';
	} catch {
		return false;
	}
}

export function markOnboardingSeen(storage: Writer | null): void {
	try {
		storage?.setItem(ONBOARDING_SEEN_KEY, 'true');
	} catch {
		// Sin almacenamiento: la guía volverá a salir.
	}
}

export function setAssistantMuted(storage: Writer | null, muted: boolean): void {
	try {
		if (muted) storage?.setItem(ASSISTANT_MUTED_KEY, 'true');
		else storage?.removeItem(ASSISTANT_MUTED_KEY);
	} catch {
		// Ignorado.
	}
}

export interface Rect {
	left: number;
	top: number;
	width: number;
	height: number;
}

/** `_targetRect`: el elemento inflado 8 px y recortado a la pantalla (o `null` si queda vacío). */
export function spotlightRect(target: Rect | null, screen: { width: number; height: number }): Rect | null {
	if (target === null) return null;
	const left = Math.max(0, target.left - 8);
	const top = Math.max(0, target.top - 8);
	const right = Math.min(screen.width, target.left + target.width + 8);
	const bottom = Math.min(screen.height, target.top + target.height + 8);
	return right <= left || bottom <= top ? null : { left, top, width: right - left, height: bottom - top };
}

export interface CardPlacement {
	mobile: boolean;
	atTop: boolean;
	onRight: boolean;
	horizontalInset: number;
	verticalInset: number;
}

/** Colocación de la tarjeta de Jashy según dónde esté el elemento resaltado. */
export function cardPlacement(rect: Rect | null, screen: { width: number; height: number }): CardPlacement {
	const mobile = screen.width < 700;
	const centerY = rect ? rect.top + rect.height / 2 : 0;
	const centerX = rect ? rect.left + rect.width / 2 : 0;
	return {
		mobile,
		atTop: rect !== null && centerY > screen.height * 0.55,
		onRight: rect === null || centerX < screen.width / 2,
		horizontalInset: mobile ? 12 : 28,
		verticalInset: mobile ? 12 : 24
	};
}
