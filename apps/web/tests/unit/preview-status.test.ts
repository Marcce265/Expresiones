// @vitest-environment jsdom

import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, expect, test } from 'vitest';
import PreviewStatus from '../../src/components/PreviewStatus.svelte';
import { previewActive } from '../../src/stores/preview';

beforeEach(() => {
  previewActive.set(false);
});

test('la isla muestra y anuncia el estado inicial', () => {
  render(PreviewStatus);
  expect(
    screen
      .getByRole('button', { name: 'Activar prueba' })
      .getAttribute('aria-pressed'),
  ).toBe('false');
  expect(screen.getByText('Prueba inactiva').getAttribute('aria-live')).toBe(
    'polite',
  );
});

test('el botón activa y desactiva el estado compartido', async () => {
  render(PreviewStatus);
  const button = screen.getByRole('button', { name: 'Activar prueba' });

  await fireEvent.click(button);
  expect(previewActive.get()).toBe(true);
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('Prueba activa')).toBeDefined();

  await fireEvent.click(button);
  expect(previewActive.get()).toBe(false);
  expect(button.getAttribute('aria-pressed')).toBe('false');
  expect(screen.getByText('Prueba inactiva')).toBeDefined();
});
