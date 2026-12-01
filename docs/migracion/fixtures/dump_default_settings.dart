// ignore_for_file: avoid_print, avoid_relative_lib_imports

import 'dart:convert';

import '../../../lib/models/storefront_settings.dart';

void main() {
  final settings = const StorefrontSettings().toMap();
  print(jsonEncode(settings));
}
