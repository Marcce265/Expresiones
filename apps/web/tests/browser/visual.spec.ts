import { expect, test } from './fixture';
import { pages } from './pages';

const visualPages = pages.filter((page) => page.id !== '404');

for (const { id, path, heading } of visualPages) {
  test(`${heading} coincide con la captura base de Astro @visual`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(
      page.getByRole('heading', { level: 1, name: heading }),
    ).toBeInViewport({ ratio: 1 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        [...document.images]
          .filter((image) => image.loading !== 'lazy' && image.currentSrc)
          .map((image) => image.decode()),
      );
    });
    await expect(page).toHaveScreenshot(`${id}.png`, {
      maxDiffPixelRatio: id === 'inicio' ? 0.005 : 0.002,
      animations: 'disabled',
      caret: 'hide',
    });
  });
}

test.describe('primera visita', () => {
  test.use({ firstVisit: true });
  test('Diálogo, errores y estado vacío coinciden con la captura base @visual', async ({
    page,
  }) => {
    await page.goto('/');
    const dialog = page.getByRole('dialog', { name: '¡Hola! Soy Jashy' });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        [...document.images]
          .filter(
            (image) =>
              image.currentSrc &&
              image.getBoundingClientRect().top < window.innerHeight,
          )
          .map((image) => image.decode()),
      );
    });
    await expect(dialog.locator('.guide-card')).toHaveScreenshot(
      'jashy-card.png',
      {
        maxDiffPixelRatio: 0.002,
        animations: 'disabled',
        caret: 'hide',
      },
    );
    const portrait = dialog.locator('.guide-portrait');
    await expect(portrait).toBeVisible();
    // Compara el personaje al tamaño real con fondo fijo. El catálogo que queda
    // detrás de sus píxeles transparentes no pertenece a este componente.
    await portrait.evaluate((element) => {
      const image = element as HTMLImageElement;
      const bounds = image.getBoundingClientRect();
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bounds.width);
      canvas.height = Math.ceil(bounds.height);
      canvas.dataset['portraitSnapshot'] = '';
      const drawing = canvas.getContext('2d')!;
      drawing.fillStyle = '#f7f4ef';
      drawing.fillRect(0, 0, canvas.width, canvas.height);
      drawing.drawImage(image, 0, 0, bounds.width, bounds.height);
      image.closest('dialog')!.querySelector('.guide-card')!.append(canvas);
    });
    const portraitSnapshot = dialog.locator('[data-portrait-snapshot]');
    await expect(portraitSnapshot).toHaveScreenshot('jashy-portrait.png', {
      maxDiffPixelRatio: 0.002,
      animations: 'disabled',
      caret: 'hide',
    });
    await portraitSnapshot.evaluate((canvas) => canvas.remove());
    await page.keyboard.press('Escape');
    const search = page.getByRole('searchbox');
    await search.fill('sin resultados qa');
    await search.press('Enter');
    await expect(page.locator('#catalogo .empty-state')).toHaveScreenshot(
      'catalogo-vacio.png',
      {
        maxDiffPixelRatio: 0.002,
      },
    );
    await page.goto('/admin/');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page.getByRole('alert')).toBeFocused();
    await expect(page.locator('.admin-card')).toHaveScreenshot(
      'admin-validacion.png',
      {
        maxDiffPixelRatio: 0.002,
      },
    );
  });
});

test('La estructura respeta las referencias Flutter y no desborda @visual', async ({
  page,
}) => {
  await page.goto('/');
  const viewport = page.viewportSize()!;
  const intro = await page.locator('.intro-copy').boundingBox();
  const photo = await page.locator('.intro-photo').boundingBox();
  expect(intro).not.toBeNull();
  expect(photo).not.toBeNull();
  const desktop = viewport.width >= 1024;
  const tablet = viewport.width === 768;
  const expectedLeft = desktop ? 274 : 20;
  const expectedTop = desktop ? 12 : tablet ? 74 : 72;
  const expectedPhotoTop = desktop
    ? 12
    : tablet
      ? 302
      : viewport.width === 320
        ? 404
        : 385;
  expect(Math.abs(intro!.x - expectedLeft)).toBeLessThanOrEqual(2);
  expect(Math.abs(intro!.y - expectedTop)).toBeLessThanOrEqual(2);
  expect(Math.abs(photo!.y - expectedPhotoTop)).toBeLessThanOrEqual(2);
  await expect(page.locator('.intro-photo img')).toHaveCSS(
    'object-fit',
    'cover',
  );
  if (desktop) {
    expect(Math.abs(photo!.y - intro!.y)).toBeLessThanOrEqual(2);
    expect(
      Math.abs(photo!.x - intro!.x - intro!.width - 18),
    ).toBeLessThanOrEqual(2);
  } else {
    expect(Math.abs(photo!.x - intro!.x)).toBeLessThanOrEqual(2);
    expect(
      Math.abs(photo!.y - intro!.y - intro!.height - 16),
    ).toBeLessThanOrEqual(2);
  }
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await expect(nav).toHaveCount(1);
  if (desktop) {
    await expect(nav.getByRole('link')).toHaveText([
      'Inicio',
      'Materiales',
      'Papel Coreano',
      'Carrito',
      'Ayuda',
    ]);
  } else {
    await expect(nav.getByRole('link', { name: 'Catálogo' })).toBeVisible();
  }
  await expect(
    page.getByRole('heading', { level: 2, name: 'Más consultados' }),
  ).toBeVisible();
  await page.goto('/admin/');
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const card = await page.locator('.admin-card').boundingBox();
  const expectedCardTop = desktop
    ? 251
    : tablet
      ? 313
      : viewport.width === 320
        ? 68
        : 214;
  expect(Math.abs(card!.y - expectedCardTop)).toBeLessThanOrEqual(2);
  await page.goto('/');
  for (const width of [
    320, 360, 390, 519, 620, 700, 767, 768, 1023, 1024, 1228, 1440, 1920,
  ]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});

test('Las tarjetas reservan la fotografía durante la carga y al fallar @visual', async ({
  page,
}) => {
  let releaseRequest: (() => void) | undefined;
  const ready = new Promise<void>((resolve) => {
    releaseRequest = resolve;
  });
  await page.route('**/_astro/limpiapipas.*.webp', async (route) => {
    await ready;
    await route.abort();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const photo = page
    .getByRole('article')
    .filter({ hasText: 'VERDE MILITAR' })
    .locator('.product-media');
  await photo.scrollIntoViewIfNeeded();
  await expect(photo.locator('.skeleton')).toBeVisible();
  await expect(photo).toHaveScreenshot('foto-cargando.png', {
    maxDiffPixelRatio: 0.002,
  });
  const initial = await photo.boundingBox();
  releaseRequest?.();
  await expect(photo.locator('.skeleton')).toHaveCount(0);
  expect(await photo.boundingBox()).toEqual(initial);
});
