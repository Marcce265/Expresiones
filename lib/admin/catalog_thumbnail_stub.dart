import 'dart:typed_data';

Future<Uint8List> buildBrowserWebp(
  Uint8List bytes, {
  required String contentType,
  required int maxEdge,
  required double quality,
}) async => throw UnsupportedError('La conversión requiere un navegador.');
