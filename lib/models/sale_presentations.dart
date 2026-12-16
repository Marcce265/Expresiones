part of 'catalog_models.dart';

String unitAmount(double price) =>
    price.toStringAsFixed(8).replaceFirst(RegExp(r'0{1,6}$'), '');

int unitTotalCents(double rate, int count) =>
    ((rate * 100000000).round() * count + 500000) ~/ 1000000;

extension UnitSales on CatalogProduct {
  bool get isWire => id == 'alambre-floral';
  bool get isPearl => id == 'perlas-decorativas';
  bool get usesUnitSales => isWire || isPearl;
  String get saleUnit => isWire ? 'VARILLA' : 'PERLA';
  double get kiloPrice =>
      double.tryParse(attributes['kiloPrice'] ?? '') ?? basePrice;
  String get saleBase => attributes['unitBase'] ?? (isWire ? '0.10' : '0.03');

  // Supabase's numeric(12,2) tiers cannot store fractional céntimos.
  // Store exact unit rates in attributes, independently of the kilo.
  List<PriceTier> get unitTiers {
    final saved = attributes['unitRates'];
    if (saved != null) {
      final tiers = <PriceTier>[];
      for (final row in saved.split(';')) {
        final fields = row.split(':');
        if (fields.length != 2) continue;
        final qty = int.tryParse(fields.first);
        final rate = double.tryParse(fields.last);
        if (qty != null &&
            qty > 1 &&
            rate != null &&
            rate.isFinite &&
            rate > 0) {
          tiers.add(PriceTier(minQuantity: qty, unitPrice: rate));
        }
      }
      return tiers..sort((a, b) => a.minQuantity.compareTo(b.minQuantity));
    }
    PriceTier legacy(int count, String key, double total) =>
        PriceTier.fromPresentationTotal(
          minQuantity: count,
          totalPrice:
              double.tryParse(attributes['packPrice_$key'] ?? '') ?? total,
        );
    return isWire
        ? [legacy(50, 'medio-ciento', 4), legacy(100, 'ciento', 7)]
        : [
            legacy(100, '100', 2.5),
            legacy(200, '200', 4.5),
            legacy(300, '300', 6),
            PriceTier.fromPresentationTotal(
              minQuantity: 1800,
              totalPrice: basePrice,
            ),
          ];
  }

  CatalogProduct forStorefront() {
    if (!usesUnitSales || attributes['storeUnits'] == 'YES') return this;
    return CatalogProduct.fromMap({
      ...toMap(),
      'description': description.replaceFirst(
        RegExp(r' POR PQT \(1800 PERLAS\)$', caseSensitive: false),
        '',
      ),
      'unitLabel': saleUnit,
      'basePrice': double.parse(saleBase),
      'attributes': {
        ...attributes,
        'storeUnits': 'YES',
        if (isWire) 'kiloPrice': kiloPrice.toString(),
      },
      'startingAt': false,
      'priceTiers': [for (final tier in unitTiers) tier.toMap()],
      'variants': [
        if (isPearl)
          for (final v in variants)
            {...v.toMap(), 'priceOverride': null, 'priceTiers': []},
      ],
    });
  }

  CatalogProduct get byKilo => CatalogProduct.fromMap({
    ...toMap(),
    'unitLabel': 'KG',
    'basePrice': kiloPrice,
    'priceTiers': [],
    'variants': [],
  });
}
