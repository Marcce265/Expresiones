-- Miniaturas WebP 480 px (calidad 85) generadas el 2026-12-16 a partir de la
-- foto completa para las 48 fotos que no tenían miniatura. Los archivos
-- <foto>_thumb480.webp ya están en el bucket `catalog` (subidos por la función
-- temporal de importación). Enlaza cada miniatura con su foto y rellena el
-- detalle faltante con la foto completa. Idempotente.
with thumbs(src, thumb) as (
  select regexp_replace(p, '_thumb480\.webp$', '') , p from (select name p from storage.objects where bucket_id = 'catalog' and name like '%\_thumb480.webp') x
),
srcs as (
  select t.thumb, o.name src from thumbs t join storage.objects o on o.bucket_id = 'catalog' and o.name ~ ('^' || regexp_replace(t.src, '([.\[\](){}^$*+?|\\])', '\\\1', 'g') || '\.[A-Za-z]+$') and o.name not like '%\_thumb480.webp'
)
update public.variants v set thumb_path = s.thumb
from srcs s where v.image_path = s.src and v.thumb_path is null;

with thumbs(src, thumb) as (
  select regexp_replace(p, '_thumb480\.webp$', ''), p from (select name p from storage.objects where bucket_id = 'catalog' and name like '%\_thumb480.webp') x
),
srcs as (
  select t.thumb, o.name src from thumbs t join storage.objects o on o.bucket_id = 'catalog' and o.name ~ ('^' || regexp_replace(t.src, '([.\[\](){}^$*+?|\\])', '\\\1', 'g') || '\.[A-Za-z]+$') and o.name not like '%\_thumb480.webp'
)
update public.families f set cover_thumb_path = s.thumb
from srcs s where f.cover_path = s.src and f.cover_thumb_path is null;

update public.families set cover_detail_path = cover_path where cover_detail_path is null and cover_path is not null;
update public.variants set detail_path = image_path where detail_path is null and image_path is not null;
