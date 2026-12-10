export function mapSource(latitude: number, longitude: number, scale = 1) {
  const marker = [latitude, longitude].join(',');
  const bbox = [
    longitude - 0.007 * scale,
    latitude - 0.004 * scale,
    longitude + 0.007 * scale,
    latitude + 0.004 * scale,
  ].join(',');
  return (
    'https://www.openstreetmap.org/export/embed.html?' +
    new URLSearchParams({ bbox, marker, layer: 'mapnik' })
  );
}
