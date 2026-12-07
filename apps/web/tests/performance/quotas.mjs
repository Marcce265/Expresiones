import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const free = {
  database: 500_000_000,
  storage: 1_000_000_000,
  uncachedEgress: 5_000_000_000,
  cachedEgress: 5_000_000_000,
  functionsPerDay: 100_000,
  authMAU: 50_000,
  realtimeMessages: 2_000_000,
  realtimePeakConnections: 200,
};
const positive = (number) => Number.isFinite(number) && number >= 0;

export function forecast({
  monthlyVisits,
  peakDailyVisits,
  functionsPerVisit,
  staticStorageBytes,
  monthlyImageReplacements,
  maxReplacementBytes,
  thumbnailsPerVisit,
  thumbnailBytes,
  detailsPerVisit,
  detailBytes,
  imageOriginFraction,
  originSnapshotsPerVisit,
  snapshotBytes,
  monthlyOtherEgress,
  databaseBytes,
  admins,
  realtimeMessages,
  realtimePeakConnections,
}) {
  const projected = {
    database: databaseBytes,
    storage:
      staticStorageBytes + monthlyImageReplacements * maxReplacementBytes,
    uncachedEgress:
      monthlyVisits *
        (imageOriginFraction *
          (thumbnailsPerVisit * thumbnailBytes +
            detailsPerVisit * detailBytes) +
          originSnapshotsPerVisit * snapshotBytes) +
      monthlyOtherEgress,
    // Attribute all image origin bytes to each bucket as a ceiling for unknown CDN classification.
    cachedEgress:
      monthlyVisits *
      imageOriginFraction *
      (thumbnailsPerVisit * thumbnailBytes + detailsPerVisit * detailBytes),
    functionsPerDay: peakDailyVisits * functionsPerVisit,
    authMAU: admins,
    realtimeMessages,
    realtimePeakConnections,
  };
  return Object.entries(free).map(([metric, limit]) => {
    const used = Math.ceil(projected[metric]);
    assert.ok(
      positive(used),
      'Falta una medición o proyección válida para ' + metric,
    );
    const fraction = used / limit;
    return {
      metric,
      used,
      limit,
      percent: Math.round(fraction * 10000) / 100,
      action:
        fraction >= 0.85
          ? 'pausar_subidas'
          : fraction >= 0.7
            ? 'corregir'
            : fraction >= 0.6
              ? 'avisar'
              : 'normal',
      fits: fraction < 0.7,
    };
  });
}

const profile = JSON.parse(
  readFileSync(
    process.argv[2] || new URL('./free-envelope.json', import.meta.url),
    'utf8',
  ),
);
assert.ok(
  Object.values(profile).every(positive) && profile.imageOriginFraction <= 1,
);
const results = forecast(profile);
console.table(results);
assert.ok(
  results.every(({ fits }) => fits),
  'El escenario supera la capacidad aprobada del plan gratuito.',
);
