import 'dart:convert';
import 'dart:io';

import 'package:expresiones/data/supabase_catalog_mapper.dart';

String id(int number) =>
    'fc000000-0000-4000-8000-${number.toString().padLeft(12, '0')}';

void main(List<String> args) {
  final category = {
    'id': id(1),
    'slug': 'materials',
    'kind': 'material',
    'name': 'Materiales',
    'description': '',
    'sort_order': 0,
  };
  final families = [
    {
      'id': id(2),
      'category_id': id(1),
      'kind': 'material',
      'slug': 'papel-qa',
      'name': 'Papel QA',
      'description': 'Envoltura de prueba',
      'sku': 'qa-01',
      'sale_unit': 'paquete',
      'base_price': 4.30,
      'starting_at': true,
      'price_is_reference': true,
      'stock_count': 40,
      'stock_status': 'in_stock',
      'prep_days': 2,
      'production_points': 4,
      'tags': ['papel', 'niño'],
      'cover_path': 'storage://catalog/demo/papel.webp',
      'cover_thumb_path': 'catalog/demo/anterior-thumb.webp',
      'cover_detail_path': 'catalog/demo/anterior.webp',
      'attributes': {
        'catalogGroup': 'Papel Coreano',
        'contenido': '5 Unidades',
      },
      'featured': true,
      'sort_order': 0,
    },
    {
      'id': id(3),
      'category_id': id(1),
      'kind': 'material',
      'slug': 'accesorio-qa',
      'name': 'Accesorio QA',
      'description': '',
      'sku': null,
      'sale_unit': 'unidad',
      'base_price': '2.15',
      'starting_at': false,
      'price_is_reference': false,
      'stock_count': null,
      'stock_status': 'check_availability',
      'prep_days': 0,
      'production_points': 0,
      'tags': <String>[],
      'cover_path': 'assets/images/module_covers/demo.jpg',
      'cover_thumb_path': null,
      'cover_detail_path': null,
      'featured': false,
      'sort_order': 0,
    },
  ];
  final variants = [
    for (final (number, slug, name, sku) in [
      (4, 'azul', 'Azul', 'qa-azul'),
      (5, 'amarillo', 'Amarillo', null),
    ])
      {
        'id': id(number),
        'family_id': id(2),
        'slug': slug,
        'name': name,
        'sku': sku,
        'color_hex': '#112255',
        'base_price': null,
        'price_is_reference': false,
        'stock_count': null,
        'stock_status': 'in_stock',
        'prep_days': null,
        'production_points': null,
        'image_path': null,
        'thumb_path': null,
        'detail_path': 'demo/$slug.webp',
        'attributes': {'paletteNumber': '01'},
        'sort_order': 0,
      },
  ];
  final familyTiers = [
    {'family_id': id(2), 'min_qty': 20, 'unit_price': 3.65, 'label': 'Oferta'},
    {'family_id': id(2), 'min_qty': 12, 'unit_price': 4.10, 'label': null},
  ];
  final variantTiers = [
    {
      'variant_id': id(4),
      'min_qty': 25,
      'unit_price': 4.20,
      'label': 'Especial',
    },
  ];
  final mapper = SupabaseCatalogMapper(
    resolveImage: (path) {
      if (path is! String) return null;
      if (path.startsWith('assets/images/')) {
        return '/${path.replaceFirst('.jpg', '.webp')}';
      }
      return 'https://media.example.invalid/catalog/${path.replaceFirst(RegExp(r'^(storage://)?catalog/'), '')}';
    },
  );
  final mapped = mapper.mapCatalog(
    families: families,
    variants: variants,
    familyPriceTiers: familyTiers,
    variantPriceTiers: variantTiers,
  );
  final result = {
    'input': {
      'schemaVersion': 1,
      'contentVersion': 7,
      'categories': [category],
      'families': families,
      'variants': variants,
      'familyPriceTiers': familyTiers,
      'variantPriceTiers': variantTiers,
      'capacity': <String, Object?>{},
      'settings': {'pickupLocation': {}, 'texts': {}, 'checkoutFields': []},
    },
    'expected': mapped
        .map((product) => {'id': product.id, ...product.toDataMap()})
        .toList(),
  };
  final serialized = '${const JsonEncoder.withIndent('  ').convert(result)}\n';
  final file = File('docs/migracion/fixtures/fase-4/catalog.json');
  if (!args.contains('--check')) {
    stdout.write(serialized);
  } else if (file.readAsStringSync() != serialized) {
    stderr.writeln(
      'El fixture de catálogo no coincide con SupabaseCatalogMapper.',
    );
    exitCode = 1;
  }
}
