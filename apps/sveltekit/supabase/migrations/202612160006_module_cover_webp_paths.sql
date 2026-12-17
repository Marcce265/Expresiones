-- Las portadas de módulo importadas apuntan a assets/images/module_covers/*.jpg,
-- pero el repositorio Flutter solo tiene los .webp; la app original cambiaba la
-- extensión al vuelo (lib/data/catalog_repository.dart:288). Aquí se corrige el
-- dato. Los archivos .webp se suben al bucket `catalog` con la misma ruta.
update public.families set
  cover_path = regexp_replace(cover_path, '\.jpg$', '.webp'),
  cover_thumb_path = regexp_replace(cover_thumb_path, '\.jpg$', '.webp'),
  cover_detail_path = regexp_replace(cover_detail_path, '\.jpg$', '.webp')
where cover_path like 'assets/images/module_covers/%.jpg'
   or cover_thumb_path like 'assets/images/module_covers/%.jpg'
   or cover_detail_path like 'assets/images/module_covers/%.jpg';
