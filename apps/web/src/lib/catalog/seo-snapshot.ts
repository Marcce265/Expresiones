import { readFileSync } from 'node:fs';
import { fallbackCatalog } from './build-snapshot';
import { projectCatalog } from './project';

const snapshotFile = process.env['CATALOG_SNAPSHOT_FILE'];
const snapshot = snapshotFile
  ? projectCatalog(
      JSON.parse(readFileSync(snapshotFile, 'utf8')),
      'https://clvxfpvkufuixfraqwil.supabase.co',
    )
  : fallbackCatalog;

export const seoCatalog = {
  version: snapshot.version,
  home: snapshot.home,
  items: [
    ...new Map(
      [...fallbackCatalog.items, ...snapshot.items].map((item) => [
        item.id,
        item,
      ]),
    ).values(),
  ],
  products: [
    ...new Map(
      [...(fallbackCatalog.products ?? []), ...(snapshot.products ?? [])].map(
        (product) => [product.id, product],
      ),
    ).values(),
  ],
};
