import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	applyTextsForm,
	changedFields,
	contentSections,
	defaultText,
	errorOrder,
	formFieldKeys,
	limits,
	mergeIntoDraft,
	normalizeWhatsapp,
	notShownKeys,
	sectionOfKey,
	textsFormFrom,
	validateTextsForm,
	validateWhatsapp,
	whatsappLink
} from '../../src/lib/admin/settings';

const data = { whatsappNumber: '51956744914', texts: { 'brand.name': 'Expresiones', 'home.title': 'Hola' }, other: 1 };

describe('CON-01 WhatsApp', () => {
	it('normaliza a 51 + 9 dígitos', () => {
		expect(normalizeWhatsapp('956744914')).toBe('51956744914');
		expect(normalizeWhatsapp('+51 956-744-914')).toBe('51956744914');
		expect(normalizeWhatsapp('0051956744914')).toBe('51956744914');
	});
	it('valida el formato peruano', () => {
		expect(validateWhatsapp('956 744 914')).toBeNull();
		expect(validateWhatsapp('12345678')).toContain('9 dígitos');
		expect(validateWhatsapp('51856744914')).not.toBeNull();
		expect(validateWhatsapp('')).not.toBeNull();
	});
	it('arma el enlace de prueba', () => {
		expect(whatsappLink('956744914')).toBe('https://wa.me/51956744914');
		expect(whatsappLink('123')).toBeNull();
	});
	it('guarda el número normalizado', () => {
		const original = textsFormFrom(data);
		const form = structuredClone(original);
		form.whatsapp = '999 888 777';
		expect(applyTextsForm(data, original, form)['whatsappNumber']).toBe('51999888777');
	});
	it('no reescribe el número si solo cambia el formato', () => {
		const original = textsFormFrom(data);
		const form = structuredClone(original);
		form.whatsapp = '+51 956 744 914';
		expect('whatsappNumber' in applyTextsForm({ ...data }, original, form)).toBe(true);
		expect(applyTextsForm({ ...data }, original, form)['whatsappNumber']).toBe('51956744914');
		expect(changedFields(original, form)).toEqual([]);
	});
});

describe('CON-02 errores ordenados', () => {
	it('lista los errores en el orden de la pantalla', () => {
		const form = textsFormFrom(data);
		form.values['brand.name'] = '  ';
		form.whatsapp = '1';
		expect(errorOrder(validateTextsForm(form))).toEqual(['brandName', 'whatsapp']);
		form.values['brand.name'] = 'X';
		expect(errorOrder(validateTextsForm(form))).toEqual(['whatsapp']);
	});
});

describe('CON-03/07/14/17 línea base y cambios', () => {
	it('ignora solo espacios al inicio y al final', () => {
		const original = textsFormFrom(data);
		const form = structuredClone(original);
		form.values['home.title'] = `  ${original.values['home.title']}  `;
		expect(changedFields(original, form)).toEqual([]);
		form.values['brand.name'] = 'Otra';
		form.values['catalog.emptyTitle'] = 'Nada';
		expect(changedFields(original, form)).toEqual(['brand.name', 'catalog.emptyTitle']);
	});
	it('conserva lo editado y toma lo nuevo de lo demás', () => {
		const base = textsFormFrom(data);
		const form = structuredClone(base);
		form.values['brand.name'] = 'Mío';
		const fresh = textsFormFrom({ ...data, texts: { 'brand.name': 'Ajeno', 'home.title': 'Nuevo' } });
		const merged = mergeIntoDraft(base, fresh, form);
		expect(merged.values['brand.name']).toBe('Mío');
		expect(merged.values['home.title']).toBe('Nuevo');
	});
	it('tras publicar la línea base nueva no deja cambios', () => {
		const base = textsFormFrom(data);
		const form = structuredClone(base);
		form.values['home.title'] = 'Título nuevo';
		const saved = applyTextsForm(data, base, form);
		const fresh = textsFormFrom(saved);
		expect(changedFields(fresh, mergeIntoDraft(base, fresh, form))).toEqual([]);
	});
});

describe('CON-05/08/13/15 especificación de campos', () => {
	const specs = contentSections.flatMap((section) => section.fields);
	it('hay 17 textos sin uso marcados (15 en secciones + 2 de marca)', () => {
		expect(notShownKeys.size).toBe(17);
		expect(specs.filter((spec) => spec.notShown)).toHaveLength(15);
	});
	it('cada sección dice dónde aparece', () => {
		for (const section of contentSections) expect(section.appearsIn.length).toBeGreaterThan(5);
	});
	it('los límites duplican el texto por defecto más largo de su tipo', () => {
		for (const spec of specs) expect(spec.maxlength, spec.key).toBeGreaterThanOrEqual(defaultText(spec.key).length * 2);
		expect(limits.brandName).toBeGreaterThanOrEqual(defaultText('brand.name').length * 2);
		expect(limits.tagline).toBeGreaterThanOrEqual(defaultText('brand.tagline').length * 2);
	});
	it('los datos reales caben en los límites', () => {
		const snapshot = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8'));
		const texts: Record<string, string> = snapshot.settings?.texts ?? {};
		for (const spec of specs) expect((texts[spec.key] ?? '').length, spec.key).toBeLessThanOrEqual(spec.maxlength);
		expect((texts['brand.name'] ?? '').length).toBeLessThanOrEqual(limits.brandName);
	});
	it('los textos de más de 40 caracteres son multilínea', () => {
		for (const spec of specs) if (defaultText(spec.key).length >= 40) expect(spec.multiline, spec.key).toBe(true);
	});
	it('los conteos de las descripciones son reales', () => {
		const help = contentSections.find((s) => s.title.startsWith('Ayuda'))!;
		expect(help.fields.filter((f) => /^help\.faq\d\.body$/.test(f.key))).toHaveLength(5);
		expect(help.description).toContain('cinco respuestas');
		const privacy = contentSections.find((s) => s.title === 'Privacidad')!;
		expect(privacy.fields.filter((f) => /^privacy\.section\d\.title$/.test(f.key))).toHaveLength(7);
		expect(privacy.description).toContain('siete secciones');
	});
	it('ubica cada campo en su sección', () => {
		expect(sectionOfKey('catalog.searchHint')).toBe('Catálogo');
		expect(sectionOfKey('brand.name')).toBeNull();
		expect(formFieldKeys.slice(0, 3)).toEqual(['brand.name', 'whatsapp', 'brand.tagline']);
	});
});
