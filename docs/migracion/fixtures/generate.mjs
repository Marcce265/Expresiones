#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { checkPublicSeed } from '../../../scripts/catalog_seed_publico.mjs';

const fixtureDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(fixtureDir, '../../..');
const args = new Set(process.argv.slice(2));
const checkOnly = args.has('--check');
const strictSource = args.has('--strict-source');
const strictLegacySource = args.has('--strict-legacy-source');
const writeMode = args.size === 0 || args.has('--write');
const supportedArgs = new Set(['--check', '--write', '--strict-source', '--strict-legacy-source']);

for (const arg of args) {
  if (!supportedArgs.has(arg)) {
    fail('Argumento desconocido: ' + arg);
  }
}
if (checkOnly && args.has('--write')) {
  fail('--check y --write son mutuamente excluyentes.');
}
if (!checkOnly && !writeMode) {
  fail('Usa --check o --write.');
}

const sourcePaths = [
  'docs/migracion/fixtures/generate.mjs',
  'docs/migracion/fixtures/dump_default_settings.dart',
  'docs/migracion/fixtures/verify_models.dart',
  'scripts/catalog_seed.json',
  'assets/data/shalom_agencies.json',
  'lib/models/storefront_settings.dart',
  'lib/models/production_capacity.dart',
  'lib/models/quote_line.dart',
  'lib/models/coordination_details.dart',
  'lib/state/app_store.dart',
];

const selectedCatalog = new Map([
  [
    'limpiapipas-premium-8mm',
    [
      'verde-militar',
      'rosado-bebe',
      'azul-electrico',
      'rojo',
      'negro',
      'blanco',
      'marron',
    ],
  ],
  ['coronitas-decorativas', ['catalogo-071']],
  [
    'tul-con-perlas',
    ['catalogo-077', 'catalogo-078', 'catalogo-079', 'catalogo-080'],
  ],
  [
    'papel-leche-cortado',
    ['catalogo-087', 'catalogo-088', 'catalogo-089', 'catalogo-090'],
  ],
  [
    'frases-en-vinil',
    ['catalogo-157', 'catalogo-158', 'catalogo-159', 'catalogo-160'],
  ],
  ['ramo-clasico-6-rosas', ['rojo', 'rosado', 'personalizado']],
]);

const selectedAgencyIds = ['181', '220', '18', '661', '53', '40', '490'];
const frozenClock = {
  timezone: 'America/Lima',
  locale: 'es-PE',
  now: '2026-12-01T10:00:00-05:00',
  date: '2026-12-01',
};

function fail(message) {
  throw new Error(message);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function jsonText(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

function sha256(input) {
  return createHash('sha256').update(input).digest('hex');
}

function uniqueSorted(values) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function duplicates(values) {
  const seen = new Set();
  const repeated = new Set();
  for (const value of values.filter(Boolean)) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return [...repeated].sort((a, b) => a.localeCompare(b));
}

async function readJson(relativePath) {
  return JSON.parse(
    await readFile(path.join(projectRoot, relativePath), 'utf8'),
  );
}

async function exists(relativePath) {
  try {
    await access(path.join(projectRoot, relativePath));
    return true;
  } catch {
    return false;
  }
}

function collectImageReferences(catalog, includeProvenance = false) {
  const references = [];
  const add = (owner, field, value) => {
    if (typeof value !== 'string' || value.trim() === '') return;
    references.push({ owner, field, path: value.trim() });
  };
  for (const family of catalog) {
    add(family.id, 'imageUrl', family.imageUrl);
    add(family.id, 'thumbnailUrl', family.thumbnailUrl);
    for (const variant of family.variants ?? []) {
      const owner = family.id + '/' + variant.id;
      add(owner, 'imageUrl', variant.imageUrl);
      add(owner, 'thumbnailUrl', variant.thumbnailUrl);
      if (includeProvenance) {
        add(owner, 'attributes.sourceImage', variant.attributes?.sourceImage);
      }
    }
  }
  return references;
}

async function inspectReferences(references) {
  const byPath = new Map();
  for (const reference of references) {
    const owners = byPath.get(reference.path) ?? [];
    owners.push(reference.owner + ':' + reference.field);
    byPath.set(reference.path, owners);
  }
  const existing = [];
  const missing = [];
  const remote = [];
  for (const [referencePath, owners] of [...byPath.entries()].sort()) {
    if (/^https?:\/\//i.test(referencePath)) {
      remote.push({ path: referencePath, owners: uniqueSorted(owners) });
    } else if (await exists(referencePath)) {
      existing.push({ path: referencePath, owners: uniqueSorted(owners) });
    } else {
      missing.push({ path: referencePath, owners: uniqueSorted(owners) });
    }
  }
  return {
    occurrences: references.length,
    unique: byPath.size,
    localExisting: existing.length,
    localMissing: missing.length,
    remote: remote.length,
    missingReferences: missing,
  };
}

async function assetRecords(references) {
  const paths = uniqueSorted(
    references
      .map((reference) => reference.path)
      .filter((referencePath) => !/^https?:\/\//i.test(referencePath)),
  );
  const records = [];
  for (const relativePath of paths) {
    const absolutePath = path.join(projectRoot, relativePath);
    const bytes = await readFile(absolutePath);
    const info = await stat(absolutePath);
    records.push({
      path: relativePath,
      sha256: sha256(bytes),
      bytes: info.size,
    });
  }
  return records;
}

function catalogCounts(catalog) {
  return {
    families: catalog.length,
    activeFamilies: catalog.filter((family) => family.isActive === true).length,
    variants: catalog.reduce(
      (total, family) => total + (family.variants?.length ?? 0),
      0,
    ),
    visibleVariants: catalog.reduce(
      (total, family) =>
        total +
        (family.isActive === true
          ? (family.variants ?? []).filter(
              (variant) => variant.isActive !== false,
            ).length
          : 0),
      0,
    ),
    familyTiers: catalog.reduce(
      (total, family) => total + (family.priceTiers?.length ?? 0),
      0,
    ),
    variantTiers: catalog.reduce(
      (total, family) =>
        total +
        (family.variants ?? []).reduce(
          (subtotal, variant) =>
            subtotal + (variant.priceTiers?.length ?? 0),
          0,
        ),
      0,
    ),
  };
}

function validateCatalogIdentity(catalog) {
  const familyIds = catalog.map((family) => family.id);
  const familySkus = catalog
    .map((family) => family.sku?.toLowerCase())
    .filter(Boolean);
  const variantSkus = [];
  const duplicateVariantIds = [];
  for (const family of catalog) {
    const variantIds = (family.variants ?? []).map((variant) => variant.id);
    for (const id of duplicates(variantIds)) {
      duplicateVariantIds.push(family.id + '/' + id);
    }
    for (const variant of family.variants ?? []) {
      if (variant.sku) variantSkus.push(variant.sku.toLowerCase());
    }
  }
  return {
    duplicateFamilyIds: duplicates(familyIds),
    duplicateFamilySkus: duplicates(familySkus),
    duplicateVariantIds: duplicateVariantIds.sort(),
    duplicateVariantSkus: duplicates(variantSkus),
  };
}

function deriveCatalog(sourceCatalog) {
  const result = [];
  for (const [familyId, variantIds] of selectedCatalog.entries()) {
    const sourceFamily = sourceCatalog.find((family) => family.id === familyId);
    if (!sourceFamily) fail('No existe la familia seleccionada ' + familyId);
    const family = clone(sourceFamily);
    family.variants = variantIds.map((variantId) => {
      const variant = sourceFamily.variants.find(
        (candidate) => candidate.id === variantId,
      );
      if (!variant) {
        fail('No existe la variante ' + familyId + '/' + variantId);
      }
      return clone(variant);
    });
    result.push(family);
  }
  return result;
}

function loadDefaultSettings() {
  const helper = path.join(fixtureDir, 'dump_default_settings.dart');
  const stdout = execFileSync('dart', [helper], {
    cwd: projectRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const settings = JSON.parse(stdout);
  settings.whatsappNumber = '00000000000';
  settings.pickupLocation = {
    name: 'Expresiones QA',
    address: 'Pje. Porvenir 149, Huancayo 12001',
    latitude: -12.0729918,
    longitude: -75.2000781,
  };
  settings.checkoutFields = [
    {
      id: 'occasion',
      label: 'Ocasión',
      icon: 'celebration',
      hint: 'Ej. cumpleaños',
      required: false,
      multiline: false,
      enabled: true,
      scope: 'both',
      inputType: 'any',
    },
    {
      id: 'pickup_reference',
      label: 'Referencia de recojo',
      icon: 'location_on',
      hint: 'Dato sintético para la captura',
      required: false,
      multiline: true,
      enabled: true,
      scope: 'pickup',
      inputType: 'any',
    },
    {
      id: 'shalom_reference',
      label: 'Referencia de Shalom',
      icon: 'local_shipping',
      hint: 'Dato sintético para la captura',
      required: true,
      multiline: false,
      enabled: true,
      scope: 'shalom',
      inputType: 'any',
    },
  ];
  return settings;
}

function buildCapacity() {
  return {
    weeklyCapacityPoints: {
      '1': 24,
      '2': 24,
      '3': 24,
      '4': 24,
      '5': 24,
      '6': 12,
      '7': 0,
    },
    deliveryWeekdays: {
      pickup: [1, 2, 3, 4, 5, 6],
      shalom: [1, 6],
    },
    pickupTimeSlots: [
      '07:00 - 08:00',
      '08:00 - 09:00',
      '09:00 - 10:00',
      '10:00 - 11:00',
      '11:00 - 12:00',
      '12:00 - 13:00',
      '13:00 - 14:00',
      '14:00 - 15:00',
      '15:00 - 16:00',
      '16:00 - 17:00',
      '17:00 - 18:00',
    ],
    pickupTimeSlotsByWeekday: {
      '6': ['08:00 - 09:00', '09:00 - 10:00', '10:00 - 11:00'],
    },
    reservedPointsByDate: {
      '2026-12-02': 20,
      '2026-12-03': 24,
      '2026-12-05': 4,
    },
    overridesByDate: {
      '2026-12-04': {
        capacityPoints: 8,
        isClosed: false,
        reason: 'Capacidad reducida de prueba',
      },
      '2026-12-08': {
        isClosed: true,
        reason: 'Cierre de prueba',
      },
    },
    horizonDays: 45,
    timezone: frozenClock.timezone,
    updatedAt: '2026-12-01T09:00:00-05:00',
  };
}

function coordinationFor(agency) {
  const common = {
    name: 'Cliente QA',
    phone: '900000000',
    destination: '',
    shalomAgencyId: '',
    shalomAgencyName: '',
    shalomAgencyAddress: '',
    shalomAgencyLocality: '',
    shalomAgencyLatitude: null,
    shalomAgencyLongitude: null,
    note: 'Datos sintéticos; no contactar ni enviar.',
    customFields: {
      Ocasión: 'Prueba visual',
    },
    termsAcceptedAt: '2026-12-01T15:00:00.000Z',
    privacyAcceptedAt: '2026-12-01T15:00:00.000Z',
    legalPolicyVersion: 'qa-2026-12-01',
    legalAcceptedVia: 'fixture-local',
  };
  return {
    pickup: {
      ...common,
      deliveryMethod: 'pickup',
      desiredDate: '2026-12-05T00:00:00-05:00',
      customFields: {
        ...common.customFields,
        'Referencia de recojo': 'Entrada de prueba',
      },
    },
    shalom: {
      ...common,
      deliveryMethod: 'shalom',
      destination:
        agency.district + ' · ' + agency.province + ' · ' + agency.department,
      shalomAgencyId: agency.id,
      shalomAgencyName: agency.locationName || agency.name,
      shalomAgencyAddress: agency.address,
      shalomAgencyLocality:
        agency.district + ' · ' + agency.province + ' · ' + agency.department,
      shalomAgencyLatitude: agency.latitude,
      shalomAgencyLongitude: agency.longitude,
      desiredDate: '2026-12-07T00:00:00-05:00',
      customFields: {
        ...common.customFields,
        'Referencia de Shalom': 'Agencia de prueba',
      },
    },
  };
}

function buildCart(agency) {
  return {
    schemaVersion: 1,
    synthetic: true,
    externalActionsAllowed: false,
    lines: [
      {
        productId: 'limpiapipas-premium-8mm',
        variantId: 'rosado-bebe',
        quantity: 8,
        customization: '',
      },
      {
        productId: 'limpiapipas-premium-8mm',
        variantId: 'verde-militar',
        quantity: 4,
        customization: '',
      },
      {
        productId: 'tul-con-perlas',
        variantId: 'catalogo-078',
        quantity: 6,
        customization: 'Prueba visual',
      },
      {
        productId: 'coronitas-decorativas',
        variantId: 'catalogo-071',
        quantity: 1,
        customization: '',
      },
    ],
    coordination: coordinationFor(agency),
  };
}

function validateCart(cart, catalog, agencies) {
  const catalogById = new Map(catalog.map((family) => [family.id, family]));
  const issues = [];
  if (cart.lines.length > 40) issues.push('Más de 40 líneas.');
  for (const line of cart.lines) {
    const family = catalogById.get(line.productId);
    if (!family) {
      issues.push('Producto inexistente: ' + line.productId);
      continue;
    }
    if (
      line.variantId &&
      !family.variants.some((variant) => variant.id === line.variantId)
    ) {
      issues.push(
        'Variante inexistente: ' + line.productId + '/' + line.variantId,
      );
    }
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 500
    ) {
      issues.push('Cantidad inválida para ' + line.productId);
    }
  }
  const shalomId = cart.coordination.shalom.shalomAgencyId;
  const agency = agencies.find((candidate) => candidate.id === shalomId);
  if (!agency || agency.web !== true || agency.canReceive !== true) {
    issues.push('Agencia Shalom no elegible: ' + shalomId);
  }
  return issues;
}

function scanSecretLikeData(value, currentPath = '$', issues = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      scanSecretLikeData(item, currentPath + '[' + index + ']', issues),
    );
    return issues;
  }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (
        /password|secret|service.?role|access.?token|refresh.?token|api.?key/i.test(
          key,
        )
      ) {
        issues.push(currentPath + '.' + key);
      }
      scanSecretLikeData(item, currentPath + '.' + key, issues);
    }
    return issues;
  }
  if (
    typeof value === 'string' &&
    (/^eyJ[A-Za-z0-9_-]{20,}\./.test(value) ||
      /^sk-[A-Za-z0-9_-]{16,}$/.test(value))
  ) {
    issues.push(currentPath);
  }
  return issues;
}

function buildCaptureScenarios(cart) {
  const quote = JSON.stringify(cart.lines);
  const pickup = JSON.stringify(cart.coordination.pickup);
  const shalom = JSON.stringify(cart.coordination.shalom);
  return {
    schemaVersion: 1,
    frozenClock: frozenClock.now,
    externalNetwork: 'blocked_except_local_assets',
    scenarios: [
      {
        id: 'public-home',
        route: '/',
        storageProfile: 'empty',
        notes: 'Portada, destacados y navegación sin carrito.',
      },
      {
        id: 'public-catalog-search',
        route: '/catalogo?buscar=tul',
        storageProfile: 'empty',
        notes: 'Búsqueda determinista con resultados del fixture.',
      },
      {
        id: 'public-product-detail',
        route: '/producto/tul-con-perlas',
        storageProfile: 'empty',
        notes: 'Detalle con variantes e imagen local existente.',
      },
      {
        id: 'public-cart-tiered',
        route: '/carrito',
        storageProfile: 'cartPickup',
        notes: 'Dos colores suman 12 unidades y activan el tramo familiar.',
      },
      {
        id: 'public-checkout-shalom',
        route: '/datos-de-entrega',
        storageProfile: 'cartShalom',
        notes: 'Agencia elegible y datos de cliente completamente sintéticos.',
      },
      {
        id: 'admin-catalog',
        route: '/admin/catalogo',
        storageProfile: 'empty',
        notes: 'No incluye sesión ni credenciales; usar Auth local aparte.',
      },
      {
        id: 'admin-capacity',
        route: '/admin/capacidad',
        storageProfile: 'empty',
        notes: 'Calendario fijado al 1 de diciembre de 2026.',
      },
    ],
    storageProfiles: {
      empty: {},
      cartPickup: {
        'expresiones.quote.v1': quote,
        'expresiones.coordination.v1': pickup,
      },
      cartShalom: {
        'expresiones.quote.v1': quote,
        'expresiones.coordination.v1': shalom,
      },
      legacyFlutterCartPickup: {
        'flutter.expresiones.quote.v1': quote,
        'flutter.expresiones.coordination.v1': pickup,
      },
      legacyFlutterCartShalom: {
        'flutter.expresiones.quote.v1': quote,
        'flutter.expresiones.coordination.v1': shalom,
      },
    },
  };
}

async function sourceFileRecords() {
  const records = {};
  for (const relativePath of sourcePaths) {
    const absolutePath = path.join(projectRoot, relativePath);
    const bytes = await readFile(absolutePath);
    const info = await stat(absolutePath);
    records['../../../' + relativePath] = {
      sha256: sha256(bytes),
      bytes: info.size,
    };
  }
  return records;
}

async function buildOutputs() {
  const sourceCatalog = await readJson('scripts/catalog_seed.json');
  const sourceAgencies = await readJson('assets/data/shalom_agencies.json');
  if (!Array.isArray(sourceCatalog) || sourceCatalog.length === 0) {
    fail('El catálogo fuente debe ser una lista no vacía.');
  }
  if (!Array.isArray(sourceAgencies.agencies)) {
    fail('El directorio Shalom fuente no contiene agencies.');
  }

  const catalog = deriveCatalog(sourceCatalog);
  const agencies = selectedAgencyIds.map((id) => {
    const agency = sourceAgencies.agencies.find(
      (candidate) => candidate.id === id,
    );
    if (!agency) fail('No existe la agencia seleccionada ' + id);
    return clone(agency);
  });
  const shalom = {
    source: sourceAgencies.source,
    updatedAt: sourceAgencies.updatedAt,
    agencies,
  };
  const settings = loadDefaultSettings();
  const capacity = buildCapacity();
  const primaryAgency = agencies.find((agency) => agency.id === '181');
  const cart = buildCart(primaryAgency);
  const captureScenarios = buildCaptureScenarios(cart);

  const sourceRuntimeRefs = collectImageReferences(sourceCatalog);
  const sourceAllRefs = collectImageReferences(sourceCatalog, true);
  const fixtureRefs = collectImageReferences(catalog, true);
  const sourceRuntimeInventory = await inspectReferences(sourceRuntimeRefs);
  const sourceAllInventory = await inspectReferences(sourceAllRefs);
  const fixtureInventory = await inspectReferences(fixtureRefs);
  const expectedCounts = {
    families: 36,
    activeFamilies: 30,
    variants: 238,
    visibleVariants: 223,
    familyTiers: 29,
    variantTiers: 0,
  };
  const actualCounts = catalogCounts(sourceCatalog);
  const countMismatches = Object.entries(expectedCounts)
    .filter(([key, expected]) => actualCounts[key] !== expected)
    .map(([key, expected]) => ({
      key,
      expected,
      actual: actualCounts[key],
    }));
  const sourceIdentity = validateCatalogIdentity(sourceCatalog);
  const identityIssues = Object.values(sourceIdentity).flat().length;
  const seedIssues = [];
  if (sourceRuntimeInventory.localMissing > 0) {
    seedIssues.push({
      code: 'CATALOG_IMAGE_REFERENCE_MISSING',
      count: sourceRuntimeInventory.localMissing,
      message: 'Hay referencias de imagen de ejecución que no existen.',
    });
  }
  if (countMismatches.length > 0) {
    seedIssues.push({
      code: 'CATALOG_COUNT_MISMATCH',
      count: countMismatches.length,
      message: 'Los conteos canónicos cambiaron.',
    });
  }
  if (identityIssues > 0) {
    seedIssues.push({
      code: 'CATALOG_DUPLICATE_IDENTITY',
      count: identityIssues,
      message: 'Hay IDs o SKU duplicados.',
    });
  }
  const canonicalSeedGate = {
    status: seedIssues.length === 0 ? 'pass' : 'blocked',
    issues: seedIssues,
  };

  const shalomIds = sourceAgencies.agencies.map((agency) => agency.id);
  const cartIssues = validateCart(cart, catalog, agencies);
  if (fixtureInventory.localMissing > 0) {
    fail(
      'El fixture contiene ' +
        fixtureInventory.localMissing +
        ' referencias de imagen faltantes.',
    );
  }
  const fixtureAssets = await assetRecords(fixtureRefs);
  if (cartIssues.length > 0) {
    fail('Referencias inválidas del carrito: ' + cartIssues.join('; '));
  }

  const inventory = {
    schemaVersion: 1,
    canonicalSeedGate,
    catalog: {
      expectedCounts,
      actualCounts,
      countMismatches,
      identity: sourceIdentity,
      runtimeImageReferences: sourceRuntimeInventory,
      allImageAndProvenanceReferences: sourceAllInventory,
    },
    fixtureCatalog: {
      counts: catalogCounts(catalog),
      identity: validateCatalogIdentity(catalog),
      imageReferences: fixtureInventory,
      assets: fixtureAssets,
      selectedFamilyIds: [...selectedCatalog.keys()],
    },
    shalom: {
      total: sourceAgencies.agencies.length,
      public: sourceAgencies.agencies.filter((agency) => agency.web === true)
        .length,
      publicReceivers: sourceAgencies.agencies.filter(
        (agency) => agency.web === true && agency.canReceive === true,
      ).length,
      withCoordinates: sourceAgencies.agencies.filter(
        (agency) =>
          Number.isFinite(agency.latitude) &&
          Number.isFinite(agency.longitude),
      ).length,
      uniqueIds: new Set(shalomIds).size,
      duplicateIds: duplicates(shalomIds),
      selectedAgencyIds,
    },
    crossReferences: {
      cartIssues,
      fixtureImageReferencesMissing: fixtureInventory.localMissing,
      selectedShalomAgencyEligible:
        primaryAgency.web === true && primaryAgency.canReceive === true,
    },
  };

  const baseOutputs = {
    'clock.json': frozenClock,
    'catalog.json': catalog,
    'storefront-settings.json': settings,
    'production-capacity.json': capacity,
    'shalom-agencies.json': shalom,
    'cart.json': cart,
    'capture-scenarios.json': captureScenarios,
    'source-inventory.json': inventory,
  };
  for (const [name, value] of Object.entries(baseOutputs)) {
    const secretLike = scanSecretLikeData(value);
    if (secretLike.length > 0) {
      fail('Campos sensibles en ' + name + ': ' + secretLike.join(', '));
    }
  }

  const generatedFiles = {};
  for (const [name, value] of Object.entries(baseOutputs)) {
    const contents = jsonText(value);
    generatedFiles[name] = {
      sha256: sha256(contents),
      bytes: Buffer.byteLength(contents),
    };
  }
  const manifest = {
    schemaVersion: 1,
    fixtureSet: 'expresiones-migracion-fase-0',
    frozenClock,
    sourceFiles: await sourceFileRecords(),
    generatedFiles,
    privacy: {
      customerData: 'synthetic',
      authDataIncluded: false,
      secretsIncluded: false,
      externalActionsAllowed: false,
      shalomDataOrigin: 'directorio empresarial público versionado',
    },
    invariants: {
      fixtureCatalogImagesExist: fixtureInventory.localMissing === 0,
      cartReferencesResolve: cartIssues.length === 0,
      shalomReferenceEligible:
        primaryAgency.web === true && primaryAgency.canReceive === true,
      canonicalSeedGate: canonicalSeedGate.status,
    },
  };
  return {
    outputs: {
      ...baseOutputs,
      'manifest.json': manifest,
    },
    canonicalSeedGate,
  };
}

async function writeOutputs(outputs) {
  for (const [name, value] of Object.entries(outputs)) {
    await writeFile(path.join(fixtureDir, name), jsonText(value), 'utf8');
  }
}

async function checkOutputs(outputs) {
  const drift = [];
  for (const [name, value] of Object.entries(outputs)) {
    const expected = jsonText(value);
    let actual;
    try {
      actual = await readFile(path.join(fixtureDir, name), 'utf8');
    } catch {
      drift.push(name + ' (faltante)');
      continue;
    }
    if (actual !== expected) drift.push(name + ' (desactualizado)');
  }
  if (drift.length > 0) {
    fail(
      'Fixtures no reproducibles: ' +
        drift.join(', ') +
        '. Ejecuta --write y revisa el diff.',
    );
  }
}

const { outputs, canonicalSeedGate } = await buildOutputs();
if (checkOnly) {
  await checkOutputs(outputs);
  console.log('Fixtures reproducibles: OK (' + Object.keys(outputs).length + ' archivos).');
} else {
  await writeOutputs(outputs);
  console.log('Fixtures generados: ' + Object.keys(outputs).length + ' archivos.');
}
console.log('Inventario del seed histórico: ' + canonicalSeedGate.status.toUpperCase() + '.');
if (strictLegacySource && canonicalSeedGate.status !== 'pass') {
  fail(
    'La semilla histórica conserva referencias retiradas. Revisa source-inventory.json.',
  );
}
if (strictSource) {
  const { seed, images } = await checkPublicSeed();
  console.log('Semilla pública vigente validada:', { version: seed.version, ...seed.summary, ...images });
}
