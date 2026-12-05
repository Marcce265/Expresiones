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
  ...snapshot,
  products: snapshot.products ?? [],
};
