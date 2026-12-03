import 'dart:convert';
import 'dart:io';

import 'package:excel/excel.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:expresiones/models/catalog_models.dart';
import 'package:expresiones/models/coordination_details.dart';
import 'package:expresiones/models/quote_line.dart';
import 'package:expresiones/services/quote_export_service.dart';
import 'package:expresiones/services/quote_message.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('genera y coteja el mensaje y documentos reales de Flutter', () async {
    final catalog = [
      CatalogProduct.fromMap({
        'id': 'papel-qa',
        'name': 'Papel de prueba',
        'sale_unit': 'paquete',
        'unitLabel': 'paquete',
        'basePrice': 5,
        'priceTiers': [
          {'minQuantity': 12, 'unitPrice': 4, 'label': 'Docena'},
        ],
        'variants': [
          {'id': 'azul', 'name': 'Azul'},
          {
            'id': 'crema',
            'name': 'Crema',
            'priceOverride': 6,
            'priceTiers': [
              {'minQuantity': 12, 'unitPrice': 4.50, 'label': 'Docena'},
            ],
          },
        ],
      }),
      CatalogProduct.fromMap({
        'id': 'tarjeta-qa',
        'name': 'Tarjeta de prueba',
        'unitLabel': 'unidad',
        'basePrice': 2.50,
      }),
    ];
    const paper = 'papel-qa';
    const card = 'tarjeta-qa';
    final date = DateTime.parse('2026-12-03T02:10:00Z').toLocal();
    expect(date.timeZoneOffset, const Duration(hours: -5));
    final cases = [
      (
        lines: [
          const QuoteLine(
            productId: paper,
            variantId: 'azul',
            quantity: 6,
            customization: '  Caja rosa  ',
          ),
          const QuoteLine(
            productId: paper,
            variantId: 'azul',
            quantity: 6,
            customization: '  Caja rosa  ',
          ),
          const QuoteLine(
            productId: card,
            quantity: 2,
            customization: 'Para ti',
          ),
        ],
        details: CoordinationDetails(
          name: '  Persona de prueba  ',
          phone: '  900000001  ',
          desiredDate: DateTime(2026, 12, 8),
          note: '  Entrega por confirmar  ',
          customFields: const {
            'Nombre': 'Duplicado',
            'Color': '  Rosa  ',
            'Ignorar': ' ',
          },
        ),
      ),
      (
        lines: [
          const QuoteLine(productId: paper, variantId: 'crema', quantity: 6),
          const QuoteLine(productId: paper, variantId: 'azul', quantity: 6),
          const QuoteLine(productId: card, quantity: 1),
        ],
        details: CoordinationDetails(
          name: 'Persona sintética',
          phone: '900000002',
          deliveryMethod: DeliveryMethod.shalom,
          destination: 'Ignorada con agencia',
          shalomAgencyId: 'agencia-qa',
          shalomAgencyName: 'Agencia de prueba',
          shalomAgencyAddress: 'Avenida de prueba 100',
          shalomAgencyLocality: 'Distrito de prueba',
          shalomAgencyLatitude: -12.125,
          shalomAgencyLongitude: -75.5,
          desiredDate: DateTime(2027, 1, 4),
        ),
      ),
      (
        lines: [
          const QuoteLine(productId: paper, quantity: 1),
          const QuoteLine(productId: paper, variantId: 'azul', quantity: 1),
          const QuoteLine(productId: card, quantity: 98),
        ],
        details: const CoordinationDetails(
          deliveryMethod: DeliveryMethod.shalom,
          destination: '  Lima  ',
        ),
      ),
      (
        lines: <QuoteLine>[],
        details: const CoordinationDetails(
          deliveryMethod: DeliveryMethod.shalom,
          shalomAgencyId: 'solo-id',
          customFields: {'Etiqueta QA': 'Nota de ejemplo'},
        ),
      ),
    ];
    final output = <Object?>[];
    for (final fixture in cases) {
      final lines = resolveQuoteLines(
        lines: fixture.lines,
        products: {for (final product in catalog) product.id: product},
      );
      final id = QuoteMessageBuilder.quoteId(date);
      final details = fixture.details;
      final xlsx = QuoteExportService.buildXlsx(
        quoteId: id,
        lines: lines,
        details: details,
        generatedAt: date,
      );
      final pdf = await QuoteExportService.buildPdf(
        quoteId: id,
        lines: lines,
        details: details,
        generatedAt: date,
      );
      final sheet = Excel.decodeBytes(xlsx).tables['Cotización']!;
      final cells = [
        for (final row in sheet.rows)
          [
            for (int i = 0; i < 4; i++)
              switch (i < row.length ? row[i]?.value : null) {
                null => null,
                TextCellValue value => value.toString(),
                IntCellValue value => value.value,
                DoubleCellValue value => double.parse(
                  value.value.toStringAsFixed(2),
                ),
                final value => throw StateError(
                  'Tipo de celda inesperado: ${value.runtimeType}',
                ),
              },
          ],
      ];
      final temporary = Directory.systemTemp.createTempSync(
        'expresiones-quote-',
      );
      late String pdfText;
      try {
        final input = File('${temporary.path}/quote.pdf')
          ..writeAsBytesSync(pdf);
        final result = Process.runSync('pdftotext', ['-raw', input.path, '-']);
        expect(result.exitCode, 0, reason: result.stderr.toString());
        pdfText = (result.stdout as String).trim().replaceAll(
          RegExp(r'\s+'),
          ' ',
        );
      } finally {
        temporary.deleteSync(recursive: true);
      }
      output.add({
        'id': id,
        'lines': fixture.lines.map((line) => line.toJson()).toList(),
        'details': {
          'name': details.name,
          'phone': details.phone,
          'deliveryMethod': details.deliveryMethod.name,
          'destination': details.destination,
          if (details.shalomAgencyId.isNotEmpty)
            'agency': {
              'id': details.shalomAgencyId,
              'name': details.shalomAgencyName,
              'locality': details.shalomAgencyLocality,
              'address': details.shalomAgencyAddress,
              if (details.shalomAgencyLatitude != null)
                'coordinates': [
                  details.shalomAgencyLatitude,
                  details.shalomAgencyLongitude,
                ],
            },
          'desiredDate': details.desiredDate
              ?.toIso8601String()
              .split('T')
              .first,
          'note': details.note,
          'customFields': details.customFields,
        },
        'message': QuoteMessageBuilder.build(
          id: id,
          lines: lines,
          details: details,
        ),
        'intro': QuoteMessageBuilder.buildWhatsappIntro(
          id: id,
          details: details,
        ),
        'spreadsheet': {'sheetName': sheet.sheetName, 'rows': cells},
        'pdfText': pdfText,
      });
    }
    final document = {
      'instant': date.toUtc().toIso8601String(),
      'products': [
        for (final product in catalog)
          {'id': product.id, ...product.toDataMap()},
      ],
      'cases': output,
    };
    final serialized =
        '${const JsonEncoder.withIndent('  ').convert(document)}\n';
    final file = File('docs/migracion/fixtures/fase-4/quote.json');
    if (Platform.environment['FASE4_WRITE_FIXTURES'] == '1') {
      file.writeAsStringSync(serialized);
    } else {
      expect(file.readAsStringSync(), serialized);
    }
  });
}
