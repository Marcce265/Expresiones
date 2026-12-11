import { catalogImageResolver } from '../../src/lib/domain/image-path';

export function adminImageResolver(supabaseOrigin?: string) {
  const mediaOrigin = 'https://imagenes.example.invalid';
  const resolve = catalogImageResolver({
    mediaOrigin,
    ...(supabaseOrigin ? { supabaseOrigin } : {}),
  });
  return (source?: string | null) => {
    const path = resolve(source ?? null);
    return path?.startsWith(mediaOrigin + '/')
      ? '/media' + path.slice(mediaOrigin.length)
      : path;
  };
}
