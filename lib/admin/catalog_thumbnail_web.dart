import 'dart:async';
import 'dart:js_interop';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:web/web.dart' as web;

/// Creates a resized WebP using the browser's native image pipeline.
/// Large photos are halved step by step before the final resize.
Future<Uint8List> buildBrowserWebp(
  Uint8List bytes, {
  required String contentType,
  required int maxEdge,
  required double quality,
}) async {
  final blob = web.Blob(
    <JSAny>[bytes.toJS].toJS,
    web.BlobPropertyBag(type: contentType),
  );
  final url = web.URL.createObjectURL(blob);
  try {
    final image = web.HTMLImageElement()
      ..decoding = 'async'
      ..src = url;
    try {
      await image.decode().toDart;
    } on Object {
      throw const FormatException('No se pudo leer la imagen seleccionada.');
    }

    final width = image.naturalWidth;
    final height = image.naturalHeight;
    if (width <= 0 || height <= 0) {
      throw const FormatException('La imagen no tiene dimensiones válidas.');
    }

    final scale = math.min(1.0, maxEdge / math.max(width, height));
    final targetWidth = math.max(1, (width * scale).round());
    final targetHeight = math.max(1, (height * scale).round());

    final preserveAlpha =
        contentType == 'image/png' || contentType == 'image/webp';
    web.CanvasImageSource source = image;
    var sourceWidth = width;
    var sourceHeight = height;
    while (sourceWidth > targetWidth * 2 && sourceHeight > targetHeight * 2) {
      final halfWidth = (sourceWidth / 2).round();
      final halfHeight = (sourceHeight / 2).round();
      source = _draw(
        source,
        sourceWidth,
        sourceHeight,
        halfWidth,
        halfHeight,
        preserveAlpha: preserveAlpha,
      );
      sourceWidth = halfWidth;
      sourceHeight = halfHeight;
    }
    final canvas = _draw(
      source,
      sourceWidth,
      sourceHeight,
      targetWidth,
      targetHeight,
      preserveAlpha: preserveAlpha,
    );

    final encoded = Completer<web.Blob?>();
    canvas.toBlob(
      ((web.Blob? webpBlob) => encoded.complete(webpBlob)).toJS,
      'image/webp',
      quality.toJS,
    );
    final webp = await encoded.future;
    // Canvas can silently return PNG when the requested encoder is missing.
    if (webp == null || webp.type != 'image/webp' || webp.size == 0) {
      throw const FormatException(
        'Este navegador no pudo convertir la imagen a WebP.',
      );
    }
    final buffer = await webp.arrayBuffer().toDart;
    return buffer.toDart.asUint8List();
  } finally {
    web.URL.revokeObjectURL(url);
  }
}

web.HTMLCanvasElement _draw(
  web.CanvasImageSource source,
  int sourceWidth,
  int sourceHeight,
  int width,
  int height, {
  bool preserveAlpha = false,
}) {
  final canvas = web.HTMLCanvasElement()
    ..width = width
    ..height = height;
  final context = canvas.context2D
    ..imageSmoothingEnabled = true
    ..imageSmoothingQuality = 'high';
  if (!preserveAlpha) {
    context.fillStyle = '#FFFFFF'.toJS;
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(
    source,
    0,
    0,
    sourceWidth,
    sourceHeight,
    0,
    0,
    width,
    height,
  );
  return canvas;
}
