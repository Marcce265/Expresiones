import 'dart:convert';
import 'dart:io';

import 'package:expresiones/models/catalog_models.dart';
import 'package:expresiones/models/coordination_details.dart';
import 'package:expresiones/models/quote_line.dart';

int cents(double soles) => (soles * 100).round();

Map<String, Object?> tierDto(PriceTier tier) => {
  'minQuantity': tier.minQuantity,
  'unitPriceCents': cents(tier.unitPrice),
  'label': tier.label,
};

Map<String, Object?> variantDto(ProductVariant variant) => {
  'id': variant.id,
  'name': variant.name,
  'sku': variant.sku,
  'priceOverrideCents': variant.priceOverride == null
      ? null
      : cents(variant.priceOverride!),
  'productionPoints': variant.productionPoints,
  'isActive': variant.isActive,
  'stock': variant.stock,
  'stockStatus': variant.stockStatus.key,
  'priceTiers': variant.priceTiers.map(tierDto).toList(),
};

Map<String, Object?> productDto(CatalogProduct product) => {
  'id': product.id,
  'name': product.name,
  'sku': product.sku,
  'unitLabel': product.unitLabel,
  'basePriceCents': cents(product.basePrice),
  'productionPoints': product.productionPoints,
  'isActive': product.isActive,
  'stock': product.stock,
  'stockStatus': product.stockStatus.key,
  'priceTiers': product.priceTiers.map(tierDto).toList(),
  'variants': product.variants.map(variantDto).toList(),
};

Map<String, Object?> lineDto(ResolvedQuoteLine line) => {
  'line': line.line.toJson(),
  'productId': line.product.id,
  'variantId': line.variant?.id,
  'tierQuantity': line.tierQuantity,
  'unitPriceCents': cents(line.unitPrice),
  'totalCents': cents(line.total),
  'displayName': line.displayName,
  'code': line.code,
  'productionPoints': line.productionPoints,
  'appliedPriceTierLabel': line.appliedPriceTierLabel,
  'priceTierLabel': line.priceTierLabel,
};

Map<String, Object?> amountsDto(
  List<ResolvedQuoteLine> lines,
  DeliveryMethod? method,
) {
  final amounts = quoteAmounts(lines, method);
  return {
    'subtotalCents': cents(amounts.subtotal),
    'transportAndPackingCents': cents(amounts.transportAndPacking),
    'totalCents': cents(amounts.total),
  };
}

void main(List<String> args) {
  final directory = File(Platform.script.toFilePath()).parent;
  final rawCatalog = jsonDecode(
    File('${directory.parent.path}/catalog.json').readAsStringSync(),
  ) as List<dynamic>;
  final catalog = <String, CatalogProduct>{
    for (final raw in rawCatalog.cast<Map<String, dynamic>>())
      raw['id'] as String: CatalogProduct.fromMap(raw),
    'familia-qa': CatalogProduct(
      id: 'familia-qa',
      name: 'Familia QA',
      category: ProductCategory.crowns,
      sku: 'qa-test',
      basePrice: 3.33,
      priceTiers: [PriceTier(minQuantity: 3, unitPrice: 2.15, label: 'trío')],
      productionPoints: 2,
      variants: [
        ProductVariant(id: 'regular', name: 'Común', priceOverride: 2.99),
        ProductVariant(
          id: 'especial',
          name: 'Especial',
          sku: 'esp',
          priceOverride: 4.13,
          priceTiers: [PriceTier(minQuantity: 3, unitPrice: 3.09)],
          productionPoints: 0,
        ),
      ],
    ),
  };
  final cart = jsonDecode(
    File('${directory.parent.path}/cart.json').readAsStringSync(),
  ) as Map<String, dynamic>;
  final source = (cart['lines'] as List<dynamic>)
      .cast<Map<String, dynamic>>()
      .map(QuoteLine.fromJson)
      .toList();

  Map<String, Object?> scenario(String name, List<QuoteLine> lines) {
    final resolved = resolveQuoteLines(lines: lines, products: catalog);
    final groups = groupQuoteLines(resolved).toList();
    return {
      'name': name,
      'input': lines.map((line) => line.toJson()).toList(),
      'resolved': resolved.map(lineDto).toList(),
      'groups': groups.map((family) => family.map(lineDto).toList()).toList(),
      'sharedPrices': groups.map(sharesQuoteUnitPrice).toList(),
      'amounts': {
        'withoutDelivery': amountsDto(resolved, null),
        'pickup': amountsDto(resolved, DeliveryMethod.pickup),
        'shalom': amountsDto(resolved, DeliveryMethod.shalom),
      },
    };
  }

  final probes = [
    for (final quantity in [-1, 1, 11, 12, 99, 100, 199, 200, 500])
      (
        productId: 'limpiapipas-premium-8mm',
        variantId: 'rosado-bebe',
        quantity: quantity,
      ),
    for (final variantId in ['regular', 'especial', null])
      for (final quantity in [0, 2, 3])
        (productId: 'familia-qa', variantId: variantId, quantity: quantity),
  ];
  final fixture = {
    'schemaVersion': 1,
    'synthetic': true,
    'products': catalog.values.map(productDto).toList(),
    'probes': [
      for (final probe in probes)
        {
          'productId': probe.productId,
          'variantId': probe.variantId,
          'quantity': probe.quantity,
          'unitPriceCents': cents(
            catalog[probe.productId]!.unitPriceFor(
              probe.quantity,
              variantId: probe.variantId,
            ),
          ),
        },
    ],
    'scenarios': [
      scenario('carrito anónimo de la fase 0', source),
      scenario('variantes comunes y especiales con personalización', const [
        QuoteLine(productId: 'familia-qa', variantId: 'regular', quantity: 2),
        QuoteLine(productId: 'familia-qa', quantity: 1),
        QuoteLine(
          productId: 'familia-qa',
          variantId: 'especial',
          quantity: 1,
          customization: 'Rosa QA',
        ),
        QuoteLine(productId: 'no-existe', quantity: 1),
        QuoteLine(
          productId: 'familia-qa',
          variantId: 'especial',
          quantity: 2,
          customization: 'Verde QA',
        ),
      ]),
      scenario('exactamente cien unidades para Shalom', [
        source.first.copyWith(quantity: 100),
      ]),
      scenario('carrito vacío', const []),
      scenario('variante inexistente y cantidad histórica inválida', const [
        QuoteLine(
          productId: 'familia-qa',
          variantId: 'inexistente',
          quantity: 0,
        ),
        QuoteLine(productId: 'familia-qa', variantId: 'regular', quantity: 1),
      ]),
    ],
  };
  final output = File('${directory.path}/pricing.json');
  final contents = '${const JsonEncoder.withIndent('  ').convert(fixture)}\n';
  if (args.contains('--check')) {
    if (output.readAsStringSync() != contents) {
      throw StateError('pricing.json difiere de las salidas actuales de Dart');
    }
  } else {
    output.writeAsStringSync(contents);
  }
}
