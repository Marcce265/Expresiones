import { describe, expect, it } from 'vitest';
import { displayProductName } from '../../src/lib/admin/display-name.ts';

describe('displayProductName', () => {
	it('quita el prefijo en papel coreano sin búsqueda', () => {
		expect(displayProductName('PAPEL COREANO PASTEL', 'korean_paper', false)).toBe('PASTEL');
	});
	it('no distingue mayúsculas y tolera espacios', () => {
		expect(displayProductName('  papel   coreano   Rosas vintage', 'korean_paper', false)).toBe('Rosas vintage');
	});
	it('muestra el nombre completo al buscar', () => {
		expect(displayProductName('PAPEL COREANO PASTEL', 'korean_paper', true)).toBe('PAPEL COREANO PASTEL');
	});
	it('no toca otros módulos', () => {
		expect(displayProductName('PAPEL COREANO PASTEL', 'materials', false)).toBe('PAPEL COREANO PASTEL');
	});
	it('si quedara vacío devuelve el nombre completo', () => {
		expect(displayProductName('PAPEL COREANO ', 'korean_paper', false)).toBe('PAPEL COREANO ');
		expect(displayProductName('PAPEL COREANO', 'korean_paper', false)).toBe('PAPEL COREANO');
	});
	it('solo quita el prefijo al inicio', () => {
		expect(displayProductName('SET PAPEL COREANO MINI', 'korean_paper', false)).toBe('SET PAPEL COREANO MINI');
		expect(displayProductName('PAPELCOREANO X', 'korean_paper', false)).toBe('PAPELCOREANO X');
	});
});
