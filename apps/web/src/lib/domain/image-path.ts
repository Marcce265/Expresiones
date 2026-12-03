export interface CatalogImageOrigins {
  readonly mediaOrigin: string;
  readonly supabaseOrigin?: string;
}

const storagePrefix = '/storage/v1/object/public/catalog/';
const safeSegment = /^[\p{L}\p{N}_][\p{L}\p{N}_. -]*$/u;

function origin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.href === `${url.origin}/`
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

function encodePath(path: string): string | null {
  try {
    const segments = path.split('/').map(decodeURIComponent);
    return segments.every((segment) => safeSegment.test(segment))
      ? segments.map(encodeURIComponent).join('/')
      : null;
  } catch {
    return null;
  }
}

export function catalogImageResolver({
  mediaOrigin,
  supabaseOrigin,
}: CatalogImageOrigins) {
  const cdn = origin(mediaOrigin);
  if (!cdn)
    throw new TypeError('El origen de imágenes debe ser un origen HTTPS.');
  const upstream = origin(supabaseOrigin);

  return (input: string | null): string | null => {
    const raw = input?.trim();
    if (!raw || /[?#!\\]/u.test(raw) || raw.startsWith('//')) return null;
    const relative = raw.replace(/^\//u, '');
    if (relative.startsWith('assets/images/')) {
      const asset = encodePath(relative);
      return (
        asset &&
        `/${asset.replace(/^(assets\/images\/module_covers\/.*)\.jpg$/u, '$1.webp')}`
      );
    }
    let path = relative;
    if (path.startsWith('storage://catalog/'))
      path = path.slice('storage://catalog/'.length);
    else if (path.startsWith('catalog/')) path = path.slice('catalog/'.length);
    else if (upstream && path.startsWith(upstream + storagePrefix))
      path = path.slice((upstream + storagePrefix).length);
    else if (path.startsWith(cdn + '/catalog/'))
      path = path.slice((cdn + '/catalog/').length);
    const encoded = encodePath(path);
    return encoded && `${cdn}/catalog/${encoded}`;
  };
}

export function catalogImagePair(
  resolve: ReturnType<typeof catalogImageResolver>,
  canonical: string | null,
  thumbnail: string | null,
  detail: string | null,
): { imageUrl: string | null; thumbnailUrl: string | null } {
  const current = resolve(canonical);
  const thumb = resolve(thumbnail);
  const full = resolve(detail);
  if (current && detail?.trim() && current !== full)
    return { imageUrl: current, thumbnailUrl: current };
  return {
    imageUrl: full ?? current ?? thumb,
    thumbnailUrl: thumb ?? current ?? full,
  };
}
