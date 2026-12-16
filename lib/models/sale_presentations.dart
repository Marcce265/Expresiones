part of 'catalog_models.dart';

/// Each price buys one complete pack. A null default uses the merchant's
/// base price. Never interpret the contents as a volume discount threshold.
typedef SalePack = ({String key, String label, double? initial});

extension SalePresentations on CatalogProduct {
  List<SalePack> get packs => switch (id) {
    'perlas-decorativas' => const [
      (key: '100', label: '100 perlas', initial: 2.50),
      (key: '200', label: '200 perlas', initial: 4.50),
      (key: '300', label: '300 perlas', initial: 6.00),
      (key: '1800', label: '1.800 perlas', initial: null),
    ],
    'alambre-floral' => const [
      (key: 'medio-ciento', label: '50 varillas', initial: 4.00),
      (key: 'ciento', label: '100 varillas', initial: 7.00),
      (key: 'kilo', label: '1 kg', initial: null),
    ],
    _ => const [],
  };

  bool get hasPresentations => packs.isNotEmpty;
  bool get hasPackColors => id == 'perlas-decorativas';

  double packPrice(SalePack pack) {
    if (pack.initial == null) return basePrice;
    final configured = double.tryParse(
      attributes['packPrice_${pack.key}'] ?? '',
    );
    return configured != null && configured.isFinite && configured > 0
        ? configured
        : pack.initial!;
  }

  /// Expand only the shop's in-memory view. The admin and cache keep the
  /// original Supabase rows, including their image, SKU and stock metadata.
  CatalogProduct forStorefront() {
    if (!hasPresentations ||
        variants.any((v) => v.attributes.containsKey('packKey'))) {
      return this;
    }
    final options = <ProductVariant>[];
    for (final source in variants.where((v) => v.isActive)) {
      for (final pack in packs) {
        if (!hasPackColors && source.id != pack.key) continue;
        options.add(
          ProductVariant.fromMap({
            ...source.toMap(),
            // Existing pearl cart IDs mean a full bag of 1,800.
            'id': hasPackColors && pack.initial != null
                ? '${source.id}--${pack.key}'
                : source.id,
            'name': hasPackColors
                ? '${source.name} · ${pack.label}'
                : pack.label,
            'priceOverride': packPrice(pack),
            'priceTiers': [],
            'attributes': {
              ...source.attributes,
              'packKey': pack.key,
              'packLabel': pack.label,
              if (hasPackColors) 'toneId': source.id,
              if (hasPackColors) 'toneName': source.name,
            },
          }),
        );
      }
    }
    final available = options.where(
      (v) => v.stockStatus != StockStatus.outOfStock,
    );
    final shown = available.isEmpty ? options : available;
    return CatalogProduct.fromMap({
      ...toMap(),
      'description': description.replaceFirst(
        RegExp(r' POR PQT \(1800 PERLAS\)$', caseSensitive: false),
        '',
      ),
      'startingAt': shown.length > 1,
      'basePrice': shown.isEmpty
          ? basePrice
          : shown.map((v) => v.priceOverride!).reduce((a, b) => a < b ? a : b),
      'priceTiers': [],
      'variants': [for (final option in options) option.toMap()],
      if (available.isEmpty) 'stockStatus': StockStatus.outOfStock.key,
    });
  }
}
