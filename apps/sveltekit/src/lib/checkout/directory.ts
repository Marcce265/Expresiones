import { parseDirectory, SHALOM_DIRECTORY_URL, type ShalomAgency } from './shalom';

let pending: Promise<ShalomAgency[]> | null = null;

/** Carga el directorio de Shalom una sola vez por visita (copia local del directorio público). */
export function loadShalomDirectory(fetcher: typeof fetch = fetch): Promise<ShalomAgency[]> {
	pending ??= fetcher(SHALOM_DIRECTORY_URL)
		.then((response) => {
			if (!response.ok) throw new Error(`Directorio Shalom: ${response.status}`);
			return response.json() as Promise<unknown>;
		})
		.then(parseDirectory)
		.catch((error: unknown) => {
			pending = null;
			throw error;
		});
	return pending;
}
