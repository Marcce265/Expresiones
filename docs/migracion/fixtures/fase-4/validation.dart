import 'dart:convert';
import 'dart:io';

import 'package:expresiones/security/input_sanitizer.dart';

void main() {
  const cases = [
    ('  Flor\t de\n Ñandú ', 250, false, true),
    ('\u202E <b>Peña</b>\r\nLínea\rDos  ', 250, true, true),
    (' @HIPERVINCULO(1) ', 250, false, true),
    ('  - SKU-010  ', 250, false, false),
    ('  Floristería ', 6, false, true),
    ('', 250, false, true),
    ('javascript:rosa', 250, false, true),
  ];
  final slugs = [null, '', ' FLOR-01 ', 'rosa_01', 'niño', 'a--b', 'a' * 101];
  const fields = {
    '  Ocasión ': ' Día\r\nfeliz ',
    '   ': 'vacío',
    'Sin valor': ' ',
    ' @Nota ': '+Prueba',
  };
  stdout.writeln(
    const JsonEncoder.withIndent('  ').convert({
      'text': [
        for (final (input, maxLength, allowNewlines, neutralizeFormula)
            in cases)
          {
            'input': input,
            'maxLength': maxLength,
            'allowNewlines': allowNewlines,
            'neutralizeFormula': neutralizeFormula,
            'expected': InputSanitizer.sanitizeText(
              input,
              maxLength: maxLength,
              allowNewlines: allowNewlines,
              neutralizeFormula: neutralizeFormula,
            ),
            'unsafe': InputSanitizer.containsSqlOrScriptInjection(input),
          },
      ],
      'slugs': [
        for (final input in slugs)
          {'input': input, 'expected': InputSanitizer.validateSafeSlug(input)},
      ],
      'customFields': {
        'input': fields,
        'expected': InputSanitizer.sanitizeCustomFields(fields),
      },
    }),
  );
}
