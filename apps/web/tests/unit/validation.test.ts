import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import dart from '../../../../docs/migracion/fixtures/fase-4/validation.json';
import {
  containsUnsafeText,
  normalizePeruvianPhone,
  sanitizeCustomFields,
  sanitizeText,
  spreadsheetText,
  validateCheckoutField,
  validateDni,
  validateName,
  validatePhone,
  validateSafeSlug,
  type CheckoutFieldRule,
} from '../../src/lib/domain/validation';

describe('validación y limpieza de entradas', () => {
  it.each(dart.text)(
    'reproduce el texto y detección de Flutter para $input',
    ({ input, expected, unsafe, ...options }) => {
      expect(sanitizeText(input, options)).toBe(expected);
      expect(containsUnsafeText(input)).toBe(unsafe);
    },
  );

  it.each(dart.slugs)(
    'reproduce la ruta de Flutter para $input',
    ({ input, expected }) => {
      expect(validateSafeSlug(input)).toBe(expected);
    },
  );

  it('reproduce los campos personalizados de Flutter y respeta el máximo', () => {
    expect(sanitizeCustomFields(dart.customFields.input)).toEqual(
      dart.customFields.expected,
    );
    const oversized = Object.fromEntries(
      Array.from({ length: 24 }, (_, i) => [`Campo ${i}`, 'a'.repeat(360)]),
    );
    const result = sanitizeCustomFields(oversized);
    expect(Object.keys(result)).toHaveLength(20);
    expect(result['Campo 0']).toHaveLength(300);
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('limpia controles y prefijos encadenados sin romper Unicode', () => {
    expect(sanitizeText('\u0085  @ =  + @ flor')).toBe('flor');
    expect(sanitizeText('a🎁', { maxLength: 2 })).toBe('a');
    expect(sanitizeText('a🎁', { maxLength: 3 })).toBe('a🎁');
    expect(sanitizeText('a\u0001\u007f\u200fb')).toBe('ab');
  });

  it.each([
    ['name', '  ', 'Escribe tu nombre.'],
    ['surname', '', 'Escribe tus apellidos.'],
    ['name', 'María 2', 'No se permiten números en el nombre.'],
    ['surname', 'Ñúñez3', 'No se permiten números en los apellidos.'],
    ['name', 'A.', 'Escribe un nombre válido.'],
    ['name', 'ñ', 'Escribe un nombre válido.'],
    ['surname', 'Ana <b>Rosa</b>', 'Escribe un apellido válido.'],
    ['surname', 'a'.repeat(121), 'Escribe un apellido válido.'],
    ['name', ' Éva  ', null],
    ['surname', 'Del Niño', null],
  ] as const)('valida %s con %s', (field, value, error) => {
    expect(validateName(value, field)).toBe(error);
  });

  it.each([
    ['', 'Escribe tu número de teléfono.'],
    ['+51 900 000 001', null],
    ['900-000-001', null],
    ['51 90', 'Ingresa un número peruano de 9 dígitos.'],
    ['+52 900 000 001', 'Ingresa un número peruano de 9 dígitos.'],
  ])('valida teléfono %s', (value, error) => {
    expect(validatePhone(value)).toBe(error);
  });

  it('normaliza el prefijo peruano solo con nueve dígitos locales', () => {
    expect(normalizePeruvianPhone('+51 900 000 001')).toBe('900000001');
    expect(normalizePeruvianPhone('51 900')).toBe('51900');
  });

  it.each([
    [' ', 'Escribe tu DNI.'],
    [' 01200000 ', null],
    ['1234567x', 'El DNI debe tener 8 dígitos.'],
    ['123456789', 'El DNI debe tener 8 dígitos.'],
  ])('valida DNI %s', (value, error) => {
    expect(validateDni(value)).toBe(error);
  });

  const required: CheckoutFieldRule = {
    enabled: true,
    required: true,
    multiline: false,
    inputType: 'any',
    scope: 'both',
  };

  it('aplica reglas dinámicas por método, obligatoriedad, formato y longitud', () => {
    expect(
      validateCheckoutField({ ...required, enabled: false }, 'pickup', ''),
    ).toBeNull();
    expect(
      validateCheckoutField({ ...required, scope: 'shalom' }, 'pickup', ''),
    ).toBeNull();
    expect(
      validateCheckoutField({ ...required, scope: 'shalom' }, 'shalom', ' '),
    ).toBe('Completa este campo.');
    expect(
      validateCheckoutField({ ...required, required: false }, 'pickup', ''),
    ).toBeNull();
    expect(validateCheckoutField(required, 'pickup', 'a'.repeat(81))).toBe(
      'Escribe un valor válido.',
    );
    expect(
      validateCheckoutField(
        { ...required, multiline: true },
        'pickup',
        'a'.repeat(300),
      ),
    ).toBeNull();
    expect(
      validateCheckoutField(
        { ...required, multiline: true },
        'pickup',
        'a'.repeat(301),
      ),
    ).toBe('Escribe un valor válido.');
    expect(
      validateCheckoutField(required, 'pickup', 'javascript: floral'),
    ).toBe('Escribe un valor válido.');
    expect(
      validateCheckoutField(
        { ...required, inputType: 'lettersOnly' },
        'pickup',
        'Rosa2',
      ),
    ).toBe('No se permiten números.');
    expect(
      validateCheckoutField(
        { ...required, inputType: 'lettersOnly' },
        'pickup',
        'Sra. Muñoz',
      ),
    ).toBeNull();
    expect(
      validateCheckoutField(
        { ...required, inputType: 'numbersOnly' },
        'pickup',
        '12A',
      ),
    ).toBe('Escribe solo números.');
    expect(
      validateCheckoutField(
        { ...required, inputType: 'numbersOnly' },
        'pickup',
        '0123',
      ),
    ).toBeNull();
  });

  it.each(['=', '+', '-', '@', '|'])(
    'protege una celda de texto que empieza con %s',
    (prefix) => {
      expect(spreadsheetText(` \t\u202e${prefix}TEXTO`)).toBe(
        `' \t${prefix}TEXTO`,
      );
      expect(spreadsheetText(`Flor ${prefix} Rosa`)).toBe(
        `Flor ${prefix} Rosa`,
      );
    },
  );

  it('mantiene los límites de los textos limpios y slugs en entradas generadas', () => {
    fc.assert(
      fc.property(
        fc.string({ unit: 'grapheme', maxLength: 80 }),
        fc.integer({ min: 0, max: 80 }),
        (input, maxLength) => {
          const clean = sanitizeText(input, { maxLength });
          expect(clean.length).toBeLessThanOrEqual(maxLength);
          expect(clean.isWellFormed()).toBe(true);
          expect(clean).not.toMatch(/^[=+\-@|]/u);
        },
      ),
      { seed: 20261201, numRuns: 180 },
    );
    fc.assert(
      fc.property(
        fc.array(fc.nat({ max: 1000 }), { minLength: 1, maxLength: 10 }),
        (segments) => {
          const slug = segments.join('-');
          expect(validateSafeSlug(` ${slug} `)).toBe(slug);
          expect(validateSafeSlug(`../${slug}`)).toBeNull();
        },
      ),
      { seed: 20261201, numRuns: 120 },
    );
  });
});
