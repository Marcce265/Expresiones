import 'package:expresiones/admin/admin_catalog_repository.dart';
import 'package:expresiones/admin/admin_portal.dart';
import 'package:expresiones/data/seed_catalog.dart';
import 'package:expresiones/models/catalog_models.dart';
import 'package:expresiones/models/coordination_details.dart';
import 'package:expresiones/models/quote_line.dart';
import 'package:expresiones/screens/product_detail_screen.dart';
import 'package:expresiones/services/catalog_search_engine.dart';
import 'package:expresiones/services/quote_message.dart';
import 'package:expresiones/theme/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class _Capture extends AdminCatalogRepository {
  _Capture()
    : super(
        client: SupabaseClient(
          'https://example.supabase.co',
          'test',
          authOptions: const AuthClientOptions(autoRefreshToken: false),
        ),
      );
  CatalogProduct? saved;
  @override
  Future<void> updateProduct(
    String productId,
    Map<String, dynamic> completeProduct,
  ) async {
    saved = CatalogProduct.fromMap(completeProduct, id: productId);
  }
}

void main() {
  final raw = seedCatalogProducts.firstWhere(
    (p) => p.id == 'perlas-decorativas',
  );
  final pearls = raw.forStorefront();
  final wire = seedCatalogProducts.firstWhere((p) => p.id == 'alambre-floral');
  test(
    'Cada combinación tiene identidad propia y WhatsApp conserva el contenido',
    () {
      expect(pearls.variants.length, 12);
      expect(pearls.variants.map((v) => v.id).toSet().length, 12);
      expect(pearls.unitPriceFor(1, variantId: 'catalogo-128'), 30);
      expect(
        CatalogSearchEngine.searchProducts(
          [pearls],
          'perlas',
          expandFamilyMatches: true,
        ),
        hasLength(1),
      );
      final lines = resolveQuoteLines(
        lines: [
          for (final id in [
            'catalogo-128--100',
            'catalogo-128--200',
            'catalogo-129--300',
            'catalogo-128',
          ])
            QuoteLine(productId: pearls.id, variantId: id, quantity: 2),
        ],
        products: {pearls.id: pearls},
      );
      expect(lines.map((v) => v.unitPrice), [2.5, 4.5, 6, 30]);
      expect(quoteAmounts(lines, DeliveryMethod.shalom).total, 91);
      final message = QuoteMessageBuilder.build(
        id: 'COT-TEST',
        lines: lines,
        details: const CoordinationDetails(),
      );
      expect(message, contains('DORADO · 100 PERLAS · S/ 2.50'));
      expect(message, contains('BLANCO · 300 PERLAS · S/ 6.00'));
    },
  );
  test('Alambre sin escala antigua ni división del precio por varillas', () {
    final p = CatalogProduct.fromMap({
      ...wire.toMap(),
      'priceTiers': [
        {'minQuantity': 100, 'unitPrice': 0.26},
      ],
    }).forStorefront();
    expect(p.unitPriceFor(100, variantId: 'medio-ciento'), 4);
    expect(p.totalFor(2, variantId: 'ciento'), 14);
    expect(p.totalFor(1, variantId: 'kilo'), 13);
    expect(p.priceTiers, isEmpty);
  });
  testWidgets('Seleccionar tamaño y luego tono conserva el tamaño en móvil', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    String? added;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(
          body: ProductDetailScreen(
            product: pearls,
            onAdd: ({required quantity, variantId, required customization}) {
              added = variantId;
            },
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    for (final label in [
      '200 perlas',
      'BLANCO',
      'Añadir al carrito · S/ 4.50',
    ]) {
      final target = find.text(label);
      await tester.ensureVisible(target);
      await tester.pumpAndSettle();
      await tester.tap(target);
      await tester.pumpAndSettle();
    }
    expect(added, 'catalogo-129--200');
  });
  for (final p in [raw, wire]) {
    testWidgets('Admin guarda un precio de ${p.id} sin duplicar variantes', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(1400, 1100);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final repo = _Capture();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: AdminProductEditorDialog(repository: repo, product: p),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final field = find.byWidgetPredicate(
        (w) =>
            w is TextFormField &&
            w.controller?.text == p.packPrice(p.packs.first).toStringAsFixed(2),
      );
      await tester.enterText(field, '3,25');
      await tester.scrollUntilVisible(
        find.text('Guardar cambios'),
        350,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Guardar cambios'));
      await tester.pumpAndSettle();
      expect(repo.saved?.variants.length, 3);
      final result = repo.saved!.forStorefront();
      expect(result.variants.first.priceOverride, 3.25);
      expect(result.variants.last.priceOverride, p.basePrice);
    });
  }
}
