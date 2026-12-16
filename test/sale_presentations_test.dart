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
  test('Perlas por paquete, sin dividir el precio', () {
    final p = CatalogProduct.fromMap({...raw.toMap(), 'basePrice': 107})
        .forStorefront();
    expect(p.variants.length, 3);
    expect(p.packages.map((v) => v.price), [30, 2.5, 4.5, 6]);
    final lines = resolveQuoteLines(
      lines: [
        for (final n in [1800, 100])
          QuoteLine(
            productId: p.id,
            variantId: 'catalogo-128--pack-$n',
            quantity: 2,
          ),
      ],
      products: {p.id: p},
    );
    expect(quoteAmounts(lines, DeliveryMethod.pickup).total, 65);
    expect(
      QuoteMessageBuilder.build(
        id: 'test',
        lines: lines,
        details: const CoordinationDetails(),
      ),
      contains('PAQUETE (100 UNIDADES)'),
    );
  });
  test('Alambre separado por paquete', () {
    final p = wire.forStorefront();
    expect(p.variants, isEmpty);
    expect(p.packages.map((v) => v.price), [13, 4, 7]);
  });
  test('El carrito anterior convierte piezas a un paquete', () {
    final line = QuoteLine.fromJson({
      'unitVersion': 2,
      'productId': pearls.id,
      'variantId': 'catalogo-128',
      'quantity': 200,
    });
    expect(line.quantity, 1);
    expect(pearls.packageFor(line.variantId)?.price, 4.5);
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
    for (final label in ['1 kg', 'Añadir al carrito · S/ 13.00']) {
      final target = find.text(label);
      await tester.ensureVisible(target);
      await tester.pumpAndSettle();
      await tester.tap(target);
      await tester.pumpAndSettle();
    }
    expect(added, '--pack-0');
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
      await tester.enterText(field, '3,25');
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
      expect(result.packageFor('--pack-40')?.price, 3.25);
      if (p.isWire) {
        expect(result.kiloPrice, 13);
      } else {
        expect(result.saleBase, "30.00");
      }
    });
  }
}
