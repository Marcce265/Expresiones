<svelte:options runes={true} />

<script lang="ts">
  import { onMount } from 'svelte';

  let marker: HTMLSpanElement;

  onMount(() => {
    const guide = marker.closest('dialog');
    const steps = guide
      ?.querySelector('template')
      ?.content.querySelectorAll<HTMLElement>('span');
    const counter = guide?.querySelector('.guide-step');
    const title = guide?.querySelector('#jashy-title');
    const message = guide?.querySelector('.guide-message');
    const portrait = guide?.querySelector<HTMLImageElement>('.guide-portrait');
    const back = guide?.querySelector<HTMLButtonElement>('[data-guide-back]');
    const next = guide?.querySelector<HTMLButtonElement>('[data-guide-next]');
    if (next) next.disabled = false;
    let index = 0;

    function show(step: number) {
      const current = steps?.[step];
      if (
        !current ||
        !steps ||
        !counter ||
        !title ||
        !message ||
        !portrait ||
        !back ||
        !next
      )
        return;
      index = step;
      counter.textContent = `Jashy · Guía ${index + 1}/${steps.length}`;
      title.textContent = current.dataset['title'] ?? '';
      message.textContent = current.dataset['message'] ?? '';
      const src = current.dataset['portrait'];
      if (src && portrait.getAttribute('src') !== src) portrait.src = src;
      back.hidden = step === 0;
      next.textContent = step + 1 === steps.length ? 'Listo' : 'Siguiente';
    }

    const lifecycle = new AbortController();
    const { signal } = lifecycle;
    back?.addEventListener(
      'click',
      () => {
        show(index - 1);
        if (!index) next?.focus();
      },
      { signal },
    );
    next?.addEventListener(
      'click',
      () => {
        if (index + 1 === steps?.length) guide?.close();
        else show(index + 1);
      },
      { signal },
    );
    guide?.addEventListener('close', () => show(0), { signal });
    return () => lifecycle.abort();
  });
</script>

<span bind:this={marker} class="guide-hydrator" aria-hidden="true"></span>

<style>
  .guide-hydrator {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
</style>
