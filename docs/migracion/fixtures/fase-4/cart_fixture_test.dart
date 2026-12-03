import 'dart:convert';
import 'dart:io';

import 'package:expresiones/models/catalog_models.dart';
import 'package:expresiones/models/quote_line.dart';
import 'package:expresiones/state/app_store.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'pricing_fixture.dart' show productDto;

const cartKey = 'expresiones.quote.v1';

CatalogProduct exampleProduct(
  String id, {
  List<String> variants = const [],
  int? stock,
  bool active = true,
}) => CatalogProduct(
  id: id,
  name: id,
  category: ProductCategory.materials,
  basePrice: 2.10,
  stock: stock,
  isActive: active,
  variants: [for (final id in variants) ProductVariant(id: id, name: id)],
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    'extrae los carritos persistidos usando AppStore y SharedPreferences',
    () async {
      final catalog = [
        exampleProduct('familia-qa', variants: ['rojo', 'azul']),
        exampleProduct('pocos', stock: 2),
        exampleProduct('inactiva', active: false),
        exampleProduct(
          'cinta-satinada-100m',
          variants: ['satin-01', 'satin-54'],
        ),
        exampleProduct('limpiapipas-premium-8mm', variants: ['marron']),
        exampleProduct('coronitas-decorativas', variants: ['catalogo-071']),
        exampleProduct('corona-perlada-plateada', variants: ['catalogo-065']),
        exampleProduct('corona-dorada-perlada-5cm', variants: ['catalogo-075']),
        exampleProduct('corona-dorada-perlada-7cm', variants: ['catalogo-076']),
      ];
      final byId = {for (final product in catalog) product.id: product};

      Future<Map<String, Object?>> snapshot(AppStore store) async {
        await Future<void>.delayed(Duration.zero);
        final preferences = await SharedPreferences.getInstance();
        final preference = preferences.getString(cartKey);
        return {
          'lines': store.resolvedLines
              .map((item) => item.line.toJson())
              .toList(),
          'lineKeys': store.resolvedLines.map((item) => item.line.key).toList(),
          'quantity': store.cartQuantity,
          'storageValue': jsonEncode(preference),
        };
      }

      final existing = [
        for (final variantId in ['catalogo-018', 'catalogo-043', 'satin-54'])
          QuoteLine(
            productId: 'cinta-satinada-100m',
            variantId: variantId,
            quantity: 2,
            customization: 'QA cinta',
          ),
        const QuoteLine(
          productId: 'cinta-satinada-100m',
          variantId: 'catalogo-062',
          quantity: 1,
        ),
        const QuoteLine(
          productId: 'cinta-satinada-100m',
          variantId: 'catalogo-999',
          quantity: 6,
        ),
        const QuoteLine(
          productId: 'limpiapipas-premium-8mm',
          variantId: 'catalogo-042',
          quantity: 3,
        ),
        for (final variantId in [
          'catalogo-063',
          'catalogo-065',
          'catalogo-074',
          'catalogo-072',
          'catalogo-071',
          'catalogo-075',
          'catalogo-076',
        ])
          QuoteLine(
            productId: 'coronitas-decorativas',
            variantId: variantId,
            quantity: 1,
          ),
        const QuoteLine(
          productId: 'familia-qa',
          variantId: 'inexistente',
          quantity: 8,
        ),
        const QuoteLine(productId: 'no-existe', quantity: 4),
        const QuoteLine(productId: 'inactiva', quantity: 2),
        const QuoteLine(productId: 'pocos', quantity: 1, customization: ' QA '),
        const QuoteLine(productId: 'pocos', quantity: 2, customization: 'QA'),
      ];
      final rawExisting = jsonEncode(
        existing.map((line) => line.toJson()).toList(),
      );
      // This fixture runs through flutter test from the migration archive.
      // ignore: invalid_use_of_visible_for_testing_member
      SharedPreferences.setMockInitialValues({cartKey: rawExisting});
      final restoredStore = AppStore(() async => catalog);
      await restoredStore.initialize();
      final restored = await snapshot(restoredStore);
      restoredStore.dispose();

      // This fixture runs through flutter test from the migration archive.
      // ignore: invalid_use_of_visible_for_testing_member
      SharedPreferences.setMockInitialValues({});
      final store = AppStore(() async => catalog);
      addTearDown(store.dispose);
      await store.initialize();

      final mutations = <Map<String, Object?>>[];
      Future<void> add(
        String productId, {
        String? variantId,
        int quantity = 1,
        String customization = '',
      }) async {
        final added = store.addProduct(
          byId[productId]!,
          variantId: variantId,
          quantity: quantity,
          customization: customization,
        );
        mutations.add({
          'type': 'add',
          'productId': productId,
          'variantId': variantId,
          'quantity': quantity,
          'customization': customization,
          'added': added,
          'result': await snapshot(store),
        });
      }

      Future<void> update(int quantity) async {
        final selected = store.resolvedLines.first.line;
        store.updateQuantity(selected, quantity);
        mutations.add({
          'type': 'update',
          'line': selected.toJson(),
          'quantity': quantity,
          'result': await snapshot(store),
        });
      }

      await add(
        'familia-qa',
        variantId: 'rojo',
        quantity: 0,
        customization: '  <b>Rosa</b>\tQA  ',
      );
      await add(
        'familia-qa',
        variantId: 'rojo',
        quantity: 4,
        customization: 'Rosa QA',
      );
      await add(
        'familia-qa',
        variantId: 'rojo',
        quantity: 1,
        customization: 'Otro nombre',
      );
      await add(
        'familia-qa',
        variantId: 'azul',
        quantity: 2,
        customization: 'Rosa QA',
      );
      await add('pocos', quantity: 3);
      await add('pocos', quantity: 2);
      await add('inactiva');
      await update(550);
      await add(
        'familia-qa',
        variantId: 'rojo',
        quantity: 1,
        customization: 'Rosa QA',
      );
      await update(500);
      await update(0);

      final fixture = {
        'schemaVersion': 1,
        'synthetic': true,
        'storageKey': 'flutter.$cartKey',
        'products': catalog.map(productDto).toList(),
        'restore': {
          'inputStorageValue': jsonEncode(rawExisting),
          'result': restored,
        },
        'mutations': mutations,
      };
      final output = File('docs/migracion/fixtures/fase-4/cart.json');
      final text = '${const JsonEncoder.withIndent('  ').convert(fixture)}\n';
      if (Platform.environment['UPDATE_CART_FIXTURE'] == '1') {
        output.writeAsStringSync(text);
      } else {
        expect(output.readAsStringSync(), text);
      }
    },
  );
}
