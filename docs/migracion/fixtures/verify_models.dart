// ignore_for_file: avoid_print, avoid_relative_lib_imports

import 'dart:convert';
import 'dart:io';

import '../../../lib/models/catalog_models.dart';
import '../../../lib/models/coordination_details.dart';
import '../../../lib/models/production_capacity.dart';
import '../../../lib/models/quote_line.dart';
import '../../../lib/models/shalom_agency.dart';
import '../../../lib/models/storefront_settings.dart';

Never _fail(String message) => throw StateError(message);

void _require(bool condition, String message) {
  if (!condition) _fail(message);
}

Map<String, dynamic> _map(Object? value) {
  if (value is! Map) _fail('Se esperaba un objeto JSON.');
  return value.map((key, item) => MapEntry(key.toString(), item));
}

Object? _readJson(Directory directory, String name) =>
    jsonDecode(File('${directory.path}/$name').readAsStringSync());

void main() {
  final directory = File(Platform.script.toFilePath()).parent;

  final rawCatalog = _readJson(directory, 'catalog.json');
  if (rawCatalog is! List) _fail('catalog.json debe ser una lista.');
  final catalog = <CatalogProduct>[
    for (final item in rawCatalog) CatalogProduct.fromMap(_map(item)),
  ];
  _require(catalog.length == 6, 'Conteo inesperado de familias.');
  _require(
    catalog.expand((family) => family.variants).length == 23,
    'Conteo inesperado de variantes.',
  );
  _require(
    catalog.any((family) => !family.isActive),
    'Falta el estado de familia inactiva.',
  );
  _require(
    catalog
        .expand((family) => family.variants)
        .any((variant) => variant.stockStatus == StockStatus.outOfStock),
    'Falta el estado agotado.',
  );

  final settings = StorefrontSettings.fromMap(
    _map(_readJson(directory, 'storefront-settings.json')),
  );
  _require(settings.checkoutFields.length == 3, 'Campos checkout incompletos.');
  _require(
    settings.text(StorefrontText.homeTitle).isNotEmpty,
    'Título de portada vacío.',
  );
  _require(
    settings.normalizedWhatsappNumber == '00000000000',
    'El WhatsApp QA debe ser inerte.',
  );

  final capacity = ProductionCapacitySnapshot.fromMap(
    _map(_readJson(directory, 'production-capacity.json')),
  );
  _require(
    capacity.availableFor(DateTime(2026, 12, 3)) == 0,
    'El día lleno no quedó sin capacidad.',
  );
  _require(
    capacity.capacityFor(DateTime(2026, 12, 4)) == 8,
    'La capacidad reducida no se conservó.',
  );
  _require(
    capacity.capacityFor(DateTime(2026, 12, 8)) == 0,
    'El cierre no se conservó.',
  );
  _require(
    capacity.pickupSlotsForDate(DateTime(2026, 12, 5)).length == 3,
    'Los horarios especiales del sábado no se conservaron.',
  );

  final shalom = ShalomAgencyCatalog.fromJson(
    _map(_readJson(directory, 'shalom-agencies.json')),
  );
  _require(shalom.agencies.length == 7, 'Conteo inesperado de agencias.');
  _require(
    shalom.publicAgencies.length == 6,
    'El filtrado de agencia no pública cambió.',
  );
  final selectedAgency = shalom.agencies
      .where((agency) => agency.id == '181')
      .single;
  _require(
    selectedAgency.isPublic && selectedAgency.canReceive,
    'La agencia del checkout dejó de ser elegible.',
  );

  final rawCart = _map(_readJson(directory, 'cart.json'));
  final rawLines = rawCart['lines'];
  _require(rawLines is List, 'cart.json no contiene lines.');
  final lines = <QuoteLine>[
    for (final item in rawLines) QuoteLine.fromJson(_map(item)),
  ];
  final Map<String, CatalogProduct> byId = {
    for (final family in catalog) family.id: family,
  };
  final resolved = resolveQuoteLines(lines: lines, products: byId);
  _require(resolved.length == 4, 'No se resolvieron todas las líneas.');
  final limpiapipas = resolved
      .where((line) => line.product.id == 'limpiapipas-premium-8mm')
      .toList(growable: false);
  _require(
    limpiapipas.length == 2 &&
        limpiapipas.every((line) => line.tierQuantity == 12) &&
        limpiapipas.every((line) => line.unitPrice == 4.5),
    'El tramo compartido de 12 unidades no se aplicó.',
  );
  final tul = resolved
      .where((line) => line.product.id == 'tul-con-perlas')
      .single;
  _require(tul.unitPrice == 7, 'El tramo de media docena del tul cambió.');

  final rawCoordination = _map(rawCart['coordination']);
  final pickup = CoordinationDetails.fromJson(_map(rawCoordination['pickup']));
  final delivery = CoordinationDetails.fromJson(
    _map(rawCoordination['shalom']),
  );
  _require(
    pickup.deliveryMethod == DeliveryMethod.pickup,
    'La coordinación de recojo no restauró.',
  );
  _require(
    delivery.deliveryMethod == DeliveryMethod.shalom &&
        delivery.shalomAgencyId == selectedAgency.id,
    'La coordinación Shalom no restauró.',
  );

  print(
    jsonEncode({
      'status': 'pass',
      'families': catalog.length,
      'variants': catalog.expand((family) => family.variants).length,
      'cartLines': resolved.length,
      'publicAgencies': shalom.publicAgencies.length,
      'checkoutFields': settings.checkoutFields.length,
    }),
  );
}
