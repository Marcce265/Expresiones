const htmlTag = /<\s*\/?\s*[a-zA-Z!/?][^>]*>/mu;
const scriptScheme = /(?:javascript\s*:|vbscript\s*:|data\s*:\s*text\/html)/iu;
const dangerousText =
  /(?:javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|on(?:load|error|click|mouseover|focus|blur|submit|change|input)\s*=|<\s*(?:script|iframe|object|embed|svg)|\beval\s*\(|\bdocument\s*\.\s*cookie|\bwindow\s*\.\s*location|\bunion\s+(?:all\s+)?select\b|\bdrop\s+table\b|\bdelete\s+from\b|\binsert\s+into\b|\bupdate\s+\w+\s+set\b|--\s*$|\/\*[\s\S]*?\*\/)/imu;
const controls =
  // eslint-disable-next-line no-control-regex -- Strip invisible control characters at input boundaries.
  /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu;
const dartWhitespaceEdges = /^[\s\u0085]+|[\s\u0085]+$/gu;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const letters = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/gu;

interface TextOptions {
  maxLength?: number;
  allowNewlines?: boolean;
  neutralizeFormula?: boolean;
}

export function sanitizeText(
  input: string,
  {
    maxLength = 250,
    allowNewlines = false,
    neutralizeFormula = true,
  }: TextOptions = {},
): string {
  let text = input
    .replace(controls, '')
    .replace(new RegExp(htmlTag, 'gmu'), '')
    .replace(new RegExp(scriptScheme, 'giu'), '');
  text = allowNewlines
    ? text.replace(/\r\n?/gu, '\n')
    : text.replace(/[\r\n\t]+/gu, ' ').replace(/\s{2,}/gu, ' ');
  text = text.replace(dartWhitespaceEdges, '');
  if (neutralizeFormula) text = text.replace(/^[=+\-@|][=+\-@|\s\u0085]*/u, '');
  const bounded = text.slice(0, maxLength).replace(dartWhitespaceEdges, '');
  // A UTF-16 cutoff must not leave half of a Unicode character in storage.
  return bounded.replace(/[\uD800-\uDBFF]$/u, '');
}

export function containsUnsafeText(input: string): boolean {
  return htmlTag.test(input) || dangerousText.test(input);
}

export function validateSafeSlug(
  input: string | null | undefined,
  maxLength = 100,
): string | null {
  const slug = input?.trim().toLowerCase() ?? '';
  return slug.length <= maxLength && slugPattern.test(slug) ? slug : null;
}

export function sanitizeCustomFields(
  input: Readonly<Record<string, string>>,
  neutralizeFormula = true,
): Readonly<Record<string, string>> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(input)) {
    if (entries.size === 20) break;
    const label = sanitizeText(key, { maxLength: 80 });
    const text = sanitizeText(value, {
      maxLength: 300,
      allowNewlines: true,
      neutralizeFormula,
    });
    if (label && text) entries.set(label, text);
  }
  return Object.freeze(Object.fromEntries(entries));
}

export function validateName(
  value: string,
  field: 'name' | 'surname',
): string | null {
  const text = value.trim();
  const [empty, digits, invalid] =
    field === 'name'
      ? [
          'Escribe tu nombre.',
          'No se permiten números en el nombre.',
          'Escribe un nombre válido.',
        ]
      : [
          'Escribe tus apellidos.',
          'No se permiten números en los apellidos.',
          'Escribe un apellido válido.',
        ];
  if (!text) return empty;
  if (/\d/u.test(text)) return digits;
  if (
    containsUnsafeText(text) ||
    (text.match(letters)?.length ?? 0) < 2 ||
    text.length > 120
  )
    return invalid;
  return null;
}

export function normalizePeruvianPhone(value: string): string {
  const digits = value.replace(/[^0-9]/gu, '');
  return digits.startsWith('51') && digits.length === 11
    ? digits.slice(2)
    : digits;
}

export function validatePhone(value: string): string | null {
  const digits = normalizePeruvianPhone(value);
  if (!digits) return 'Escribe tu número de teléfono.';
  return digits.length === 9 ? null : 'Ingresa un número peruano de 9 dígitos.';
}

export function validateDni(value: string): string | null {
  const digits = value.trim();
  if (!digits) return 'Escribe tu DNI.';
  return /^\d{8}$/u.test(digits) ? null : 'El DNI debe tener 8 dígitos.';
}

export interface CheckoutFieldRule {
  enabled: boolean;
  required: boolean;
  multiline: boolean;
  inputType: 'any' | 'lettersOnly' | 'numbersOnly';
  scope: 'both' | 'pickup' | 'shalom';
}

export function validateCheckoutField(
  field: CheckoutFieldRule,
  delivery: 'pickup' | 'shalom',
  value: string,
): string | null {
  if (!field.enabled || (field.scope !== 'both' && field.scope !== delivery))
    return null;
  const text = value.trim();
  if (!text) return field.required ? 'Completa este campo.' : null;
  if (text.length > (field.multiline ? 300 : 80) || containsUnsafeText(text))
    return 'Escribe un valor válido.';
  if (field.inputType === 'lettersOnly' && /\d/u.test(text))
    return 'No se permiten números.';
  if (field.inputType === 'numbersOnly' && !/^\d+$/u.test(text))
    return 'Escribe solo números.';
  return null;
}

/** Spreadsheet writers must use explicit text cell types for these values. */
export function spreadsheetText(input: string): string {
  const text = input.replace(controls, '');
  return /^\s*[=+\-@|]/u.test(text) ? `'${text}` : text;
}
