part of 'catalog_models.dart';

String unitAmount(double price) => price.toStringAsFixed(2);
int unitTotalCents(double rate, int count) => (rate * 100).round() * count;

typedef Pack = ({int size, String label, double price});

extension UnitSales on CatalogProduct {
  bool get isWire => id == 'alambre-floral';
  bool get isPearl => id == 'perlas-decorativas';
  bool get usesUnitSales => isWire || isPearl;
  String get saleUnit => 'PAQUETE';
  double get kiloPrice =>
      double.tryParse(attributes['kiloPrice'] ?? '') ?? basePrice;
  String get saleBase =>
      (isWire
              ? kiloPrice
              : double.tryParse(attributes['largeBag'] ?? '') ?? 30.0)
          .toStringAsFixed(2);

  // The editor reuses quantity rows. Prices here are for whole packs.
  List<PriceTier> get unitTiers {
    final rates = attributes['packRates'] ?? attributes['unitRates'];
    if (rates != null) {
      final rows = <PriceTier>[];
      for (final row in rates.split(';')) {
        final fields = row.split(':');
        if (fields.length != 2) continue;
        final n = int.tryParse(fields.first);
        final value = double.tryParse(fields.last);
        if (n == null ||
            n < 2 ||
            value == null ||
            value <= 0 ||
            !value.isFinite ||
            isPearl && n == 1800) {
          continue;
        }
        rows.add(
          PriceTier(
            minQuantity: n,
            unitPrice: attributes.containsKey('packRates')
                ? value
                : (value * n * 100).round() / 100,
          ),
        );
      }
      return rows..sort((a, b) => a.minQuantity.compareTo(b.minQuantity));
    }
    PriceTier pack(int n, String key, double price) => PriceTier(
      minQuantity: n,
      unitPrice: double.tryParse(attributes['packPrice_$key'] ?? '') ?? price,
    );
    return isWire
        ? [pack(50, 'medio-ciento', 4), pack(100, 'ciento', 7)]
        : [pack(100, '100', 2.5), pack(200, '200', 4.5), pack(300, '300', 6)];
  }

  List<Pack> get packages => [
    (
      size: isWire ? 0 : 1800,
      label: isWire ? '1 kg' : 'Paquete (1.800 unidades)',
      price: double.parse(saleBase),
    ),
    for (final t in unitTiers)
      (
        size: t.minQuantity,
        label: 'Paquete (${t.minQuantity} ${isWire ? 'varillas' : 'unidades'})',
        price: t.unitPrice,
      ),
  ];

  Pack? packageFor(String? key) {
    if (key == 'kilo' && isWire) return packages.first;
    final size = int.tryParse(key?.split('--pack-').last ?? '');
    return packages.where((p) => p.size == size).firstOrNull;
  }

  CatalogProduct forStorefront() {
    if (!usesUnitSales) return this;
    return CatalogProduct.fromMap({
      ...toMap(),
      'description': description.replaceFirst(
        RegExp(r' POR PQT \(1800 PERLAS\)$', caseSensitive: false),
        '',
      ),
      'unitLabel': 'PAQUETE',
      'basePrice': packages.map((p) => p.price).reduce((a, b) => a < b ? a : b),
      'attributes': {...attributes, if (isWire) 'kiloPrice': saleBase},
      'startingAt': true,
      'priceTiers': [],
      'variants': [
        if (isPearl)
          for (final v in variants)
            {...v.toMap(), 'priceOverride': null, 'priceTiers': []},
      ],
    });
  }

  CatalogProduct forPackage(Pack pack) => CatalogProduct.fromMap({
    ...toMap(),
    'unitLabel': pack.label,
    'basePrice': pack.price,
    'startingAt': false,
    'priceTiers': [],
  });
}
