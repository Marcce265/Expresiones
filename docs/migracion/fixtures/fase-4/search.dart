// ignore_for_file: avoid_print, avoid_relative_lib_imports

import 'dart:convert';
import 'dart:io';

import '../../../../lib/models/catalog_models.dart';
import '../../../../lib/services/catalog_search_engine.dart';

Map<String, Object?> _variantData(ProductVariant variant) => {
  'id': variant.id,
  'name': variant.name,
  'sku': variant.sku,
  'isActive': variant.isActive,
  'attributes': variant.attributes,
};

Map<String, Object?> _productData(CatalogProduct product) => {
  'id': product.id,
  'name': product.name,
  'description': product.description,
  'category': product.category.key,
  'sku': product.sku,
  'isActive': product.isActive,
  'sortOrder': product.sortOrder,
  'tags': product.tags,
  'attributes': product.attributes,
  'variants': product.variants.map(_variantData).toList(),
};

List<List<String?>> _ids(Iterable<CatalogTile> tiles) => [
  for (final tile in tiles) [tile.product.id, tile.variant?.id],
];

String _generateFixture(List<dynamic> data) {
  final catalog = [
    for (final row in data) CatalogProduct.fromMap(row as Map<String, dynamic>),
    CatalogProduct(
      id: 'cinta-satinada-100m',
      name: 'Cinta satinada 100 m',
      category: ProductCategory.materials,
      description: 'Rollo de cinta de 4 cm para rosas eternas.',
      basePrice: 29,
      tags: ['listón', 'rollo'],
      variants: [
        ProductVariant(id: 'qa-sat-01', name: 'Blanco', sku: 'SAT-01'),
        ProductVariant(
          id: 'qa-sat-02',
          name: 'N.°2 · Rojo pasión',
          sku: 'SAT-02',
          attributes: {'paletteNumber': '2'},
        ),
      ],
    ),
    CatalogProduct(
      id: 'papel-coreano-impermeable',
      name: 'Papel Coreano Abejita',
      category: ProductCategory.koreanPaper,
      description: 'Papel impermeable con diseño de abejitas.',
      basePrice: 10,
      sku: 'PA-02',
    ),
    CatalogProduct(
      id: 'qa-papel-dorado',
      name: 'Envoltura coreana',
      category: ProductCategory.koreanPaper,
      description: 'Envoltura con puntitos dorados para moños.',
      basePrice: 10,
    ),
    CatalogProduct(
      id: 'qa-luces-tienda',
      name: 'Luz',
      sku: 'LU-02',
      category: ProductCategory.materials,
      basePrice: 1,
      sortOrder: 7,
      attributes: {'size': 'mini'},
      tags: ['guirnalda'],
    ),
    CatalogProduct(
      id: 'qa-luces-almacen',
      name: 'Luz',
      sku: 'QA-02',
      category: ProductCategory.materials,
      basePrice: 1,
      sortOrder: 2,
      tags: ['moño'],
      variants: [
        ProductVariant(
          id: 'qa-inactiva',
          name: 'Verde fosforescente',
          isActive: false,
        ),
      ],
    ),
    CatalogProduct(
      id: 'qa-algebra',
      name: 'Álgebra',
      sku: 'LUZ',
      category: ProductCategory.personalizedGifts,
      basePrice: 1,
      sortOrder: 12,
    ),
    CatalogProduct(
      id: 'qa-luces-sucursal',
      name: 'Luz',
      sku: 'LU-03',
      category: ProductCategory.materials,
      basePrice: 1,
      sortOrder: 7,
    ),
    CatalogProduct(
      id: 'qa-familia-privada',
      name: 'Luz no visible',
      category: ProductCategory.materials,
      basePrice: 1,
      isActive: false,
    ),
    CatalogProduct(
      id: 'qa-accesorios',
      name: 'Accesorio',
      category: ProductCategory.materials,
      description: 'Regalos para ambientación, incluye una luz.',
      basePrice: 1,
      variants: [
        ProductVariant(id: 'qa-variante-luces', name: 'Luces'),
        ProductVariant(id: 'qa-variante-guinda', name: 'Guinda'),
      ],
    ),
  ];
  final queries = [
    '',
    ' ',
    'la a de',
    'en',
    'cintas',
    'cinta satinada',
    'cinta roja',
    'cinta blanca',
    'negro',
    'limpiapipas',
    'limpiapipas rosado',
    'limpiapipas azul eléctrico',
    'xs-13',
    'sát-02',
    'coronas',
    'papeles de abejita',
    'papel coreano',
    'papeles de moños',
    'moño',
    'moños',
    'minis',
    'guirnalda luz',
    'luces',
    'luz',
    'álgebra',
    'regalos personalizados',
    'rojo <b>pasión</b>',
    'verde fosforescente',
    'xyz',
    'x' * 300,
  ];
  final normalizations = [
    ...queries,
    ' Ñandú, niño y piñata. ¡AZÚCAR! ',
    'ÀÁÄÂ ÈÉËÊ ÌÍÏÎ ÒÓÖÔ ÙÚÜÛ Ñ',
    'ÃÕåçøßœÆ İ \u212A',
    'aİb',
    'İ' * 300,
    'Cafe\u0301 y Nin\u0303o',
    'x\u200Fy\u202Ez\u2060w',
    'hola\u0000 js\t\r\n\u00A0qt',
    '甲乙 🧵✨ <span>Moño</span>',
    'x javascript : hola vbscript: x data: text/html y',
    '\u0085x\u0085\u0085y\u0085',
    '\u0085${'x' * 239} z',
    '${'x' * 238} ñ café',
    '${'a' * 239}🧵 fin',
  ];
  final stems = [
    '',
    ' de ',
    'sol',
    'luces',
    'lapices',
    'papeles',
    'flores',
    'camiones',
    'ciudades',
    'paz',
    'relojes',
    'rosales',
    'trajes',
    'dulces',
    'chocolates',
    'cintas',
    'limpiapipas',
    'glass',
    'rojas',
    'rojo',
    'dorado',
    'perla',
    'silicona',
    'mariposa',
    'brocheta',
    'pistola',
    'corona',
    'margarita',
    'abejita',
  ];
  final family = catalog.firstWhere(
    (item) => item.id == 'limpiapipas-premium-8mm',
  );
  final noVariants = catalog.firstWhere(
    (item) => item.id == 'qa-luces-almacen',
  );
  final familyTiles = [
    for (final variant in family.variants.where((variant) => variant.isActive))
      (product: family, variant: variant),
    (product: noVariants, variant: null),
  ];
  final labelVariants = [
    ProductVariant(id: 'qa-normal', name: 'Sin numeración · Verde'),
    ProductVariant(
      id: 'qa-paleta',
      name: 'N.°1 · Azul eléctrico',
      attributes: {'paletteNumber': '1'},
    ),
    ProductVariant(
      id: 'qa-sin-separador',
      name: 'Sin separador',
      attributes: {'paletteNumber': '2'},
    ),
    ProductVariant(
      id: 'qa-separador-final',
      name: 'Separador final·',
      attributes: {'paletteNumber': '3'},
    ),
  ];
  return const JsonEncoder.withIndent('  ').convert({
    'catalog': catalog.map(_productData).toList(),
    'normalizations': [
      for (final input in normalizations)
        {
          'input': input,
          'normalized': CatalogSearchEngine.normalize(input),
          'tokens': CatalogSearchEngine.tokenizeQuery(input),
        },
    ],
    'stems': [
      for (final token in stems)
        {'token': token, 'expected': CatalogSearchEngine.stemToken(token)},
    ],
    'searches': [
      for (final query in queries)
        for (final expand in [false, true])
          {
            'query': query,
            'expandFamilyMatches': expand,
            'expected': _ids(
              CatalogSearchEngine.searchProducts(
                catalog,
                query,
                expandFamilyMatches: expand,
              ),
            ),
          },
    ],
    'familyNames': [
      for (final product in catalog)
        {'id': product.id, 'expected': familyDisplayName(product)},
    ],
    'variantNames': [
      for (final variant in labelVariants)
        {
          'variant': _variantData(variant),
          'expected': variantDisplayName(variant),
        },
    ],
    'familyFilters': [
      for (final query in ['', 'limpiapipas azul', 'xs-13', 'LUZ', 'txt'])
        {
          'query': query,
          'expected': _ids(
            CatalogSearchEngine.filterFamilyTiles(familyTiles, query),
          ),
        },
    ],
    'defaults': {
      'maxQueryLength': CatalogSearchEngine.maxQueryLength,
      'pageSize': CatalogSearchEngine.defaultPageSize,
      'inputFilterDebounceMs':
          CatalogSearchEngine.inputFilterDebounce.inMilliseconds,
    },
  });
}

void main(List<String> args) {
  const encoded = String.fromEnvironment('EXPRESIONES_SEARCH_FIXTURE');
  if (encoded.isNotEmpty) {
    print(
      _generateFixture(jsonDecode(utf8.decode(base64Decode(encoded))) as List),
    );
    return;
  }

  // Execute the same dart2js runtime as Flutter Web. Case conversion and the
  // order of items with equal relevance can differ on the Dart VM.
  final source = File(Platform.script.toFilePath());
  final directory = source.parent;
  final data = File('${directory.parent.path}/catalog.json').readAsBytesSync();
  final temporary = Directory.systemTemp.createTempSync('expresiones-search-');
  final program = '${temporary.path}/search.js';
  String output;
  try {
    final compiler = Process.runSync(Platform.resolvedExecutable, [
      'compile',
      'js',
      '-O2',
      '--no-source-maps',
      '-DEXPRESIONES_SEARCH_FIXTURE=${base64Encode(data)}',
      source.path,
      '-o',
      program,
    ]);
    if (compiler.exitCode != 0) {
      stderr.write(compiler.stdout);
      stderr.write(compiler.stderr);
      exitCode = compiler.exitCode;
      return;
    }
    final runner = Process.runSync('node', [program], stdoutEncoding: utf8);
    if (runner.exitCode != 0) {
      stderr.write(runner.stderr);
      exitCode = runner.exitCode;
      return;
    }
    output = runner.stdout as String;
  } finally {
    temporary.deleteSync(recursive: true);
  }

  final fixture = File('${directory.path}/search.json');
  if (args.contains('--check')) {
    if (!fixture.existsSync() || fixture.readAsStringSync() != output) {
      stderr.writeln('El fixture search.json difiere del motor Dart actual.');
      exitCode = 1;
    }
  } else {
    fixture.writeAsStringSync(output);
  }
}
