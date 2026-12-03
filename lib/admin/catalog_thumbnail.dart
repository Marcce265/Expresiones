/// Exposes the browser's native WebP encoder on Flutter web.
library;

export 'catalog_thumbnail_stub.dart'
    if (dart.library.js_interop) 'catalog_thumbnail_web.dart';
