export function mapSource(latitude: number, longitude: number) {
  const marker = [latitude, longitude].join(',');
  const bbox = [
    longitude - 0.007,
    latitude - 0.004,
    longitude + 0.007,
    latitude + 0.004,
  ].join(',');
  return (
    'https://www.openstreetmap.org/export/embed.html?' +
    new URLSearchParams({ bbox, marker, layer: 'mapnik' })
  );
}
