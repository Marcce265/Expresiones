import 'dart:async';
import 'dart:js_interop';
import 'dart:typed_data';

import 'package:web/web.dart' as web;

Future<({String name, Uint8List bytes})?> pickCatalogImage({
  required int maximumBytes,
}) async {
  final selection = Completer<web.File?>();
  final input = web.HTMLInputElement()
    ..type = 'file'
    ..accept = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
  input.style.display = 'none';

  // Read the selected File itself. Using an object URL via XHR would require
  // allowing blob: in connect-src, even though the photo is already local.
  input.addEventListener(
    'change',
    ((web.Event _) => selection.complete(input.files?.item(0))).toJS,
    web.AddEventListenerOptions(once: true),
  );
  input.addEventListener(
    'cancel',
    ((web.Event _) => selection.complete(null)).toJS,
    web.AddEventListenerOptions(once: true),
  );
  web.document.body!.appendChild(input);

  try {
    input.click();
    final file = await selection.future;
    if (file == null) return null;
    if (file.size > maximumBytes) {
      throw const FormatException('La imagen no puede superar 8 MB.');
    }
    final buffer = await file.arrayBuffer().toDart;
    return (name: file.name, bytes: buffer.toDart.asUint8List());
  } finally {
    input.remove();
  }
}
