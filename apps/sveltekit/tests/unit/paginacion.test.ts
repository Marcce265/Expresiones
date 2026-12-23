import { expect, it } from 'vitest';
import { fetchAll, type OpsQuery } from '../../src/lib/admin/ops.ts';

it('recupera todas las filas incluso después de diez páginas completas', async () => {
	const rows = Array.from({ length: 5001 }, (_, id) => ({ id }));
	const read = () => ({
		range: async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null })
	}) as unknown as OpsQuery;
	expect(await fetchAll(read)).toEqual(rows);
});

it('detiene la lectura si el servidor ignora el rango', async () => {
	const read = () => ({
		range: async () => ({ data: [{ id: 1 }], error: null })
	}) as unknown as OpsQuery;
	await expect(fetchAll(read, 1)).rejects.toThrow('continuar la lectura');
});
