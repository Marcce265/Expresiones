import type { DeliveryMethod } from '../domain/capacity';
import {
  containsUnsafeText,
  normalizePeruvianPhone,
  sanitizeCustomFields,
  sanitizeText,
  validateCheckoutField,
  validateDni,
  validateName,
  validatePhone,
} from '../domain/validation';
import type { CoordinationOptions } from './protocol';

export const coordinationSessionKey = 'expresiones.coordination.v1';
type Field = CoordinationOptions['fields'][number];

export function activeFields(fields: readonly Field[], method: DeliveryMethod) {
  return fields.filter(
    ({ id, label, enabled, scope }, index) =>
      enabled &&
      (scope === 'both' || method === scope) &&
      !/^(?:field_)?(?:name|last_name|phone|dni|notes?)$/iu.test(id) &&
      !/^(?:nombre(?: completo)?|apellidos?|tel[eé]fono|dni|notas?|observaciones|fecha|horario|agencia)$/iu.test(
        label.trim(),
      ) &&
      fields.findIndex((field) => field.id === id) === index,
  );
}

export function readContacts(
  form: FormData,
  fields: readonly Field[],
  method: DeliveryMethod,
) {
  const text = (key: string) => String(form.get(key) ?? '').trim();
  const name = text('name');
  const surname = text('surname');
  const phone = text('phone');
  const dni = method === 'shalom' ? text('dni') : '';
  const note = text('note');
  const candidates = [
    validateName(name, 'name'),
    validateName(surname, 'surname'),
    validatePhone(phone),
    method === 'shalom' ? validateDni(dni) : null,
    note.length > 500 || containsUnsafeText(note)
      ? 'Escribe una nota válida, de hasta 500 caracteres.'
      : null,
    ...fields.map((field) => {
      const error = validateCheckoutField(
        field,
        method,
        text('extra-' + field.id),
      );
      return error ? field.label + '. ' + error : null;
    }),
  ];
  return {
    errors: candidates.filter((error) => error !== null),
    contacts: {
      name: sanitizeText(name),
      surname: sanitizeText(surname),
      phone: normalizePeruvianPhone(phone),
      dni,
      note: sanitizeText(note, {
        maxLength: 500,
        allowNewlines: true,
        neutralizeFormula: false,
      }),
      customFields: sanitizeCustomFields(
        Object.fromEntries(
          fields.map(({ id, label }) => [label, text('extra-' + id)]),
        ),
        false,
      ),
    },
  };
}
