import 'dart:io';

import 'package:expresiones/data/catalog_repository.dart';
import 'package:expresiones/data/production_capacity_repository.dart';
import 'package:expresiones/data/site_settings_repository.dart';
import 'package:expresiones/models/production_capacity.dart';
import 'package:expresiones/models/storefront_settings.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test(
    'los repositorios Flutter leen el Supabase local sin usar fallbacks',
    () async {
      HttpOverrides.global = null;
      final client = _localClientFromEnvironment();
      addTearDown(() async {
        await client.removeAllChannels();
        await client.dispose();
      });

      final catalogRepository = CatalogRepository(
        client: client,
        fallbackProducts: const [],
        cacheKey: 'expresiones.fase2.smoke.catalog',
      );
      await catalogRepository.watchProducts().first.timeout(
        const Duration(seconds: 20),
      );

      expect(
        catalogRepository.lastSource,
        CatalogDataSource.supabase,
        reason: 'El catálogo no debe resolverse desde caché ni semilla local.',
      );
      const settingsFallbackMarker = '__FASE2_SETTINGS_FALLBACK__';
      const settingsFallback = StorefrontSettings(
        whatsappNumber: '000000000',
        texts: {StorefrontText.brandName: settingsFallbackMarker},
      );
      final settingsRepository = SupabaseSiteSettingsRepository(
        client: client,
        fallback: settingsFallback,
      );
      final settings = await settingsRepository
          .watch()
          .skip(1)
          .first
          .timeout(const Duration(seconds: 20));

      expect(
        settings.text(StorefrontText.brandName),
        isNot(settingsFallbackMarker),
        reason:
            'site_settings.public debe existir y contener un objeto válido.',
      );
      expect(
        settings.normalizedWhatsappNumber,
        isNot(settingsFallback.whatsappNumber),
        reason: 'La configuración no debe ser el fallback centinela.',
      );

      const capacityFallbackMarker = '__FASE2_CAPACITY_FALLBACK__';
      const capacityFallback = ProductionCapacitySnapshot(
        weeklyCapacityPoints: {DateTime.monday: 987654321},
        horizonDays: 1,
        timezone: capacityFallbackMarker,
      );
      final capacity = await SupabaseCapacityRepository(
        client: client,
        fallback: capacityFallback,
      ).load().timeout(const Duration(seconds: 20));

      expect(
        capacity.timezone,
        isNot(capacityFallbackMarker),
        reason: 'availability.public debe existir y contener un objeto válido.',
      );
      expect(
        capacity.toMap(),
        isNot(equals(capacityFallback.toMap())),
        reason: 'La capacidad no debe ser el fallback centinela.',
      );
    },
    timeout: const Timeout(Duration(seconds: 60)),
  );
}

SupabaseClient _localClientFromEnvironment() {
  final rawUrl = Platform.environment['SUPABASE_TEST_URL']?.trim() ?? '';
  final publishableKey =
      Platform.environment['SUPABASE_TEST_PUBLISHABLE_KEY']?.trim() ?? '';
  final uri = Uri.tryParse(rawUrl);
  final isExpectedLocalUrl =
      uri != null &&
      uri.scheme == 'http' &&
      uri.host == '127.0.0.1' &&
      uri.port == 54321 &&
      (uri.path.isEmpty || uri.path == '/') &&
      uri.query.isEmpty &&
      uri.fragment.isEmpty &&
      uri.userInfo.isEmpty;

  if (!isExpectedLocalUrl) {
    throw StateError(
      'SUPABASE_TEST_URL debe ser http://127.0.0.1:54321; '
      'se rechazó cualquier destino no local.',
    );
  }
  if (publishableKey.isEmpty) {
    throw StateError('Falta SUPABASE_TEST_PUBLISHABLE_KEY.');
  }

  return SupabaseClient(
    rawUrl,
    publishableKey,
    authOptions: const AuthClientOptions(autoRefreshToken: false),
  );
}
