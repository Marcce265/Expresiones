import {
	fullTourSteps,
	isAssistantMuted,
	markOnboardingSeen,
	setAssistantMuted,
	shouldShowOnboarding,
	type TourResult,
	type TourStep
} from './guide';

function safeStorage(): Storage | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

/** Estado de la guía de Jashy (`showJashyTour` y `GuidePreferences`). */
class TourStore {
	open = $state(false);
	steps = $state.raw<readonly TourStep[]>([]);
	index = $state(0);
	/** «No molestar» activado: solo cambia el texto del botón de Ayuda y evita la guía inicial. */
	muted = $state(false);
	#remember = false;
	#onboardingChecked = false;

	/** Primera visita: la guía completa sale una vez, cuando el catálogo ya cargó. */
	maybeStartOnboarding(): void {
		if (this.#onboardingChecked || typeof window === 'undefined') return;
		this.#onboardingChecked = true;
		const storage = safeStorage();
		this.muted = isAssistantMuted(storage);
		if (this.muted || !shouldShowOnboarding(storage)) return;
		this.start(fullTourSteps(), true);
	}

	loadPreferences(): void {
		this.muted = isAssistantMuted(safeStorage());
	}

	start(steps: readonly TourStep[], remember = false): void {
		if (steps.length === 0) return;
		this.steps = steps;
		this.index = 0;
		this.#remember = remember;
		this.open = true;
	}

	/** `_repeatAssistantTour`: reactiva la guía si estaba silenciada y la repite completa. */
	repeat(): void {
		const storage = safeStorage();
		if (this.muted) {
			setAssistantMuted(storage, false);
			this.muted = false;
		}
		this.start(fullTourSteps());
	}

	next(): void {
		if (this.index >= this.steps.length - 1) this.close('completed');
		else this.index += 1;
	}

	previous(): void {
		if (this.index > 0) this.index -= 1;
	}

	close(result: TourResult): void {
		const storage = safeStorage();
		if (this.#remember) markOnboardingSeen(storage);
		if (result === 'doNotDisturb') {
			setAssistantMuted(storage, true);
			this.muted = true;
		}
		this.open = false;
		this.#remember = false;
	}
}

export const tour = new TourStore();
