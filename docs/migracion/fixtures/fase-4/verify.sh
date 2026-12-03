#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
fixtures=docs/migracion/fixtures/fase-4

for fixture in catalog pricing_fixture search; do
  dart "$fixtures/$fixture.dart" --check
done
for fixture in capacity_fixture validation; do
  dart "$fixtures/$fixture.dart" | cmp - "$fixtures/$fixture.json"
done
TZ=America/Lima flutter test --no-pub --reporter expanded \
  "$fixtures/cart_fixture_test.dart" "$fixtures/quote_fixture_test.dart"
