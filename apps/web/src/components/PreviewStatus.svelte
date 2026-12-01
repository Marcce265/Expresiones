<script lang="ts">
  import { onMount } from 'svelte';
  import { previewActive } from '../stores/preview';

  let active = $state(previewActive.get());
  let ready = $state(false);

  onMount(() => {
    ready = true;
    return previewActive.subscribe((value) => {
      active = value;
    });
  });

  function toggle(): void {
    previewActive.set(!previewActive.get());
  }
</script>

<div class="preview-controls">
  <button
    type="button"
    aria-pressed={active}
    disabled={!ready}
    onclick={toggle}
  >
    Activar prueba
  </button>
  <p aria-live="polite">{active ? 'Prueba activa' : 'Prueba inactiva'}</p>
</div>

<style>
  .preview-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1rem;
    margin-top: 2rem;
  }

  button {
    min-height: 2.75rem;
    padding: 0.6rem 1rem;
    border: 1px solid var(--color-accent);
    border-radius: 0.5rem;
    background: var(--color-accent);
    color: white;
    cursor: pointer;
    font: inherit;
    font-weight: 600;
  }

  button[aria-pressed='true'] {
    background: var(--color-accent-soft);
    color: var(--color-accent);
  }

  button:disabled {
    cursor: default;
  }

  p {
    margin: 0;
    color: var(--color-muted);
  }
</style>
