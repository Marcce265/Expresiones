import { fullTourSteps, type TourStep } from './guide.ts';

/** Estado de la guía de Jashy, que se abre desde Ayuda. */
class TourStore {
	open = $state(false);
	steps = $state.raw<readonly TourStep[]>([]);
	index = $state(0);

	start(): void {
		this.steps = fullTourSteps();
		this.index = 0;
		this.open = true;
	}
	next(): void {
		if (this.index >= this.steps.length - 1) this.close();
		else this.index += 1;
	}
	previous(): void {
		if (this.index > 0) this.index -= 1;
	}
	close(): void {
		this.open = false;
	}
}

export const tour = new TourStore();
