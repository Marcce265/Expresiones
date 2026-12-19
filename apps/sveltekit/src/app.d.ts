// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			/** Panel de administración: sección visible en esta entrada del historial. */
			adminView?: string;
		}
		// interface Platform {}
	}
}

export {};
