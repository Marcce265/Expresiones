import 'package:expresiones/admin/admin_catalog_repository.dart';
import 'package:expresiones/admin/admin_portal.dart';
import 'package:expresiones/data/seed_catalog.dart';
import 'package:expresiones/models/catalog_models.dart';
import 'package:expresiones/models/coordination_details.dart';
import 'package:expresiones/models/quote_line.dart';
import 'package:expresiones/screens/product_detail_screen.dart';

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
  test('Perlas por unidad con escalas entre tonos y compatibilidad con carritos anteriores', () {
    expect(pearls.variants.length, 3);
    expect(pearls.totalFor(100), 2.5);
    expect(pearls.totalFor(200), 4.5);
    expect(pearls.totalFor(1800), 30);
    final old = QuoteLine.fromJson({
      'productId': raw.id,
      'variantId': 'catalogo-128--100',
      'quantity': 2,
    });
    expect(old.quantity, 200);
    expect(QuoteLine.fromJson(old.toJson()).quantity, 200);
    final lines = resolveQuoteLines(
      lines: [
        old,
        QuoteLine(productId: raw.id, variantId: 'catalogo-129', quantity: 100),
      ],
      products: {raw.id: pearls},
    );
    expect(quoteAmounts(lines, DeliveryMethod.pickup).total, 6);
    expect(
      QuoteMessageBuilder.build(
        id: 'test',
        lines: lines,
        details: const CoordinationDetails(),
      ),
      contains('300 × PERLA'),
    );
  });
  test('El redondeo de 49 y 51 perlas respeta el ciento y el embalaje', () {
    final lines = resolveQuoteLines(
      lines: [
        QuoteLine(productId: raw.id, variantId: 'catalogo-128', quantity: 49),
        QuoteLine(productId: raw.id, variantId: 'catalogo-129', quantity: 51),
      ],
      products: {raw.id: pearls},
    );
    expect(quoteAmounts(lines, DeliveryMethod.shalom).total, 7.5);
  });
  test('Alambre por varilla y por kilo separados', () {
    final p = wire.forStorefront();
    expect(p.variants, isEmpty);
    expect(p.totalFor(50), 4);
    final lines = resolveQuoteLines(
      lines: [
        QuoteLine(productId: p.id, quantity: 100),
        QuoteLine(productId: p.id, variantId: 'kilo', quantity: 2),
      ],
      products: {p.id: p},
    );
    expect(lines.map((l) => l.total), [7, 26]);
    expect(groupQuoteLines(lines).length, 2);
    expect(
      QuoteMessageBuilder.build(
        id: 'test',
        lines: lines,
        details: const CoordinationDetails(),
      ),
      contains('2 × KG'),
    );
  });
  testWidgets('En móvil el kilo mantiene su precio propio', (tester) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    String? added;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: Scaffold(
          body: ProductDetailScreen(
            product: wire.forStorefront(),
            onAdd: ({required quantity, variantId, required customization}) {
              added = variantId;
            },
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    for (final label in ['1 kg · S/ 13.00', 'Añadir al carrito · S/ 13.00']) {
      final target = find.text(label);
      await tester.ensureVisible(target);
      await tester.pumpAndSettle();
      await tester.tap(target);
      await tester.pumpAndSettle();
    }
    expect(added, 'kilo');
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
            w.controller?.text == unitAmount(p.unitTiers.first.unitPrice),
      );
      await tester.enterText(field, '0,015');
      final qty = find.byWidgetPredicate(
        (w) =>
            w is TextFormField &&
            w.controller?.text == p.unitTiers.first.minQuantity.toString(),
      );
      await tester.enterText(qty, '40');
      await tester.scrollUntilVisible(
        find.text('Guardar cambios'),
        350,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Guardar cambios'));
      await tester.pumpAndSettle();
      expect(repo.saved?.variants.length, p.isWire ? 0 : 3);
      final result = repo.saved!.forStorefront();
      expect(result.unitPriceFor(40), 0.015);
      if (p.isWire) {
        expect(result.kiloPrice, 13);
      } else {
        expect(result.totalFor(1800).toStringAsFixed(2), "30.00");
      }
    });
  }
}
