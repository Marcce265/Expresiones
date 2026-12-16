import 'catalog_models.dart';
import 'coordination_details.dart';

class QuoteLine {
  const QuoteLine({
    required this.productId,
    required this.quantity,
    this.variantId,
    this.customization = '',
  });

  final String productId;
  final String? variantId;
  final int quantity;
  final String customization;

  String get key => '$productId::${variantId ?? ''}::${customization.trim()}';

  QuoteLine copyWith({
    int? quantity,
    String? variantId,
    bool clearVariant = false,
    String? customization,
  }) {
    return QuoteLine(
      productId: productId,
      quantity: quantity ?? this.quantity,
      variantId: clearVariant ? null : variantId ?? this.variantId,
      customization: customization ?? this.customization,
    );
  }

  Map<String, Object?> toJson() => {
    'productId': productId,
    'unitVersion': 3,
    'variantId': variantId,
    'quantity': quantity,
    'customization': customization,
  };

  factory QuoteLine.fromJson(Map<String, Object?> json) {
    final pid = json['productId'];
    if (json['unitVersion'] != 3 &&
        (pid == 'perlas-decorativas' || pid == 'alambre-floral')) {
      final id = json['variantId'] as String? ?? '';
      final bits = id.split('--');
      final count = (json['quantity'] as num?)?.toInt() ?? 1;
      final units = json['unitVersion'] == 2 && id != 'kilo';
      final size = units
          ? count
          : pid == 'perlas-decorativas'
          ? (bits.length > 1 ? int.tryParse(bits.last) ?? 1800 : 1800)
          : id == 'kilo'
          ? 0
          : id == 'ciento'
          ? 100
          : 50;
      final tone = pid == 'perlas-decorativas' ? bits.first : '';
      return QuoteLine(
        productId: pid as String,
        variantId: '$tone--pack-$size',
        quantity: units ? 1 : count,
      );
    }
    return QuoteLine(
      productId: json['productId'] as String? ?? '',
      variantId: json['variantId'] as String?,
      quantity: (json['quantity'] as num?)?.toInt() ?? 1,
      customization: json['customization'] as String? ?? '',
    );
  }
}

class ResolvedQuoteLine {
  const ResolvedQuoteLine({
    required this.line,
    required this.product,
    this.pricingQuantity,
    this.priorUnits = 0,
  });

  final QuoteLine line;
  final CatalogProduct product;

  /// Total units of the same product family in the quote. Quantity tiers use
  /// this value, so one unit of each colour still reaches the dozen price.
  final int? pricingQuantity;
  final int priorUnits;
  int get packingUnits => line.quantity;
  int get tierQuantity => pricingQuantity ?? line.quantity;

  ProductVariant? get variant => product.variantById(line.variantId);
  double get unitPrice =>
      product.unitPriceFor(tierQuantity, variantId: line.variantId);
  double get total {
    final amount = unitPrice * (line.quantity < 1 ? 1 : line.quantity);
    if (!product.usesUnitSales) return amount;
    // Round once across tones, assigning any leftover cent to the next line.
    return (unitTotalCents(unitPrice, priorUnits + line.quantity) -
            unitTotalCents(unitPrice, priorUnits)) /
        100;
  }

  String get displayName =>
      variant == null ? product.name : '${product.name} · ${variant!.name}';
  String? get code => variant?.sku ?? product.sku;
  int get productionPoints =>
      product.productionPointsFor(line.variantId) * packingUnits;

  String? get appliedPriceTierLabel {
    final tiers = variant != null && variant!.priceTiers.isNotEmpty
        ? variant!.priceTiers
        : product.priceTiers;
    PriceTier? selected;
    for (final tier in tiers) {
      if (tier.appliesTo(tierQuantity)) selected = tier;
    }
    if (selected == null) return null;
    return selected.label ?? 'Desde ${selected.minQuantity}';
  }

  String get priceTierLabel =>
      appliedPriceTierLabel ??
      (line.quantity == 1 ? 'Por ${product.unitLabel}' : 'Precio aplicado');
}

Iterable<List<ResolvedQuoteLine>> groupQuoteLines(
  Iterable<ResolvedQuoteLine> lines,
) {
  final families = <String, List<ResolvedQuoteLine>>{};
  for (final line in lines) {
    families
        .putIfAbsent('${line.product.id}:${line.product.unitLabel}', () => [])
        .add(line);
  }
  return families.values;
}

bool sharesQuoteUnitPrice(List<ResolvedQuoteLine> family) => family.every(
  (line) =>
      line.unitPrice == family.first.unitPrice &&
      line.appliedPriceTierLabel == family.first.appliedPriceTierLabel,
);

({double subtotal, double transportAndPacking, double total}) quoteAmounts(
  List<ResolvedQuoteLine> lines,
  DeliveryMethod? method,
) {
  final subtotal = lines.fold<double>(0, (sum, line) => sum + line.total);
  final transportAndPacking = method == DeliveryMethod.shalom
      ? shalomPackingFee(lines.fold(0, (sum, line) => sum + line.packingUnits))
      : 0.0;
  return (
    subtotal: subtotal,
    transportAndPacking: transportAndPacking,
    total: subtotal + transportAndPacking,
  );
}

/// Resolves every quote line against the catalog.
///
/// Product-level quantity tiers are shared by all variants: twelve units of
/// different colours count as a dozen. Variants that define their own tiers
/// are grouped separately so their special prices are not mixed.
List<ResolvedQuoteLine> resolveQuoteLines({
  required Iterable<QuoteLine> lines,
  required Map<String, CatalogProduct> products,
}) {
  final resolved = <({QuoteLine line, CatalogProduct product})>[];
  final quantities = <String, int>{};
  for (final line in lines) {
    var product = products[line.productId];
    if (product == null) continue;
    if (product.usesUnitSales) {
      final pack = product.packageFor(line.variantId);
      if (pack == null) continue;
      product = product.forPackage(pack);
    }
    resolved.add((line: line, product: product));
    final group = _pricingGroup(product, line.variantId);
    final quantity = line.quantity < 1 ? 1 : line.quantity;
    quantities[group] = (quantities[group] ?? 0) + quantity;
  }
  final offsets = <String, int>{};
  return resolved.map((item) {
    final key = _pricingGroup(item.product, item.line.variantId);
    final offset = offsets[key] ?? 0;
    offsets[key] = offset + item.line.quantity;
    return ResolvedQuoteLine(
      line: item.line,
      product: item.product,
      pricingQuantity: quantities[key],
      priorUnits: offset,
    );
  }).toList();
}

String _pricingGroup(CatalogProduct product, String? variantId) {
  if (product.usesUnitSales) return '${product.id}::${product.unitLabel}';
  final variant = product.variantById(variantId);
  return variant != null && variant.priceTiers.isNotEmpty
      ? '${product.id}::${variant.id}'
      : product.id;
}
