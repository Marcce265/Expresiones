import 'dart:typed_data';

import 'package:file_selector/file_selector.dart';

Future<({String name, Uint8List bytes})?> pickCatalogImage({
  required int maximumBytes,
}) async {
  const types = XTypeGroup(
    label: 'Imágenes',
    extensions: ['jpg', 'jpeg', 'png', 'webp'],
  );
  final file = await openFile(acceptedTypeGroups: const [types]);
  if (file == null) return null;
  if (await file.length() > maximumBytes) {
    throw const FormatException('La imagen no puede superar 8 MB.');
  }
  return (name: file.name, bytes: await file.readAsBytes());
}
