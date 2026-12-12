// Compare only this pair. The panorama has a different footprint and orientation.
export function comparison(onClose: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#comparison')!;
  const plates = document.querySelector<HTMLElement>('#plates')!;
  const status = document.querySelector<HTMLElement>('#pair-status')!;
  const retry = document.querySelector<HTMLButtonElement>('#retry-pair')!;
  const slider = document.querySelector<HTMLInputElement>('#split')!;
  const divider = plates.querySelector<HTMLElement>('.divider')!;
  const presets = [...dialog.querySelectorAll<HTMLButtonElement>('[data-split]')];
  let ready = false, pending = false;

  function setSplit(split: number) {
    slider.value = String(split);
    const percent = slider.valueAsNumber;
    plates.style.setProperty('--split', percent + '%');
    divider.hidden = percent === 0 || percent === 100;
    slider.setAttribute('aria-valuetext', '可见光 ' + percent + '%，尘埃图 ' + (100 - percent) + '%');
    for (const button of presets) button.setAttribute('aria-pressed', String(Number(button.dataset.split) === percent));
  }

  async function load() {
    if (ready || pending) return;
    pending = true;
    retry.hidden = true;
    status.querySelector('span')!.textContent = '正在加载同一视场的两幅影像…';
    const optical = document.querySelector<HTMLImageElement>('#optical')!;
    const dust = document.querySelector<HTMLImageElement>('#dust')!;
    optical.src = '/whirlpool-galaxy/detail-optical.webp';
    dust.src = '/whirlpool-galaxy/detail-dust.webp';
    try {
      await Promise.all([optical.decode(), dust.decode()]);
      if ([optical, dust].some(image => image.naturalWidth !== 1600 || image.naturalHeight !== 2155)) {
        throw new Error('Unexpected comparison grid');
      }
      ready = true;
      plates.hidden = false;
      status.hidden = true;
    } catch {
      status.querySelector('span')!.textContent = '局部影像未能加载。可以重试或返回全景。';
      retry.hidden = false;
    } finally {
      pending = false;
    }
  }

  // Cover the entire photograph with a native range for keyboard and screen reader
  // support. Pointer capture also lets a touch begin anywhere, not only on the line.
  function drag(event: PointerEvent) {
    const box = slider.getBoundingClientRect();
    setSplit(Math.round(100 * (event.clientX - box.left) / box.width));
  }
  slider.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    slider.focus({ preventScroll: true });
    slider.setPointerCapture(event.pointerId);
    drag(event);
  });
  slider.addEventListener('pointermove', event => { if (slider.hasPointerCapture(event.pointerId)) drag(event); });
  slider.addEventListener('input', () => setSplit(slider.valueAsNumber));
  for (const button of presets) button.addEventListener('click', () => setSplit(Number(button.dataset.split)));
  retry.addEventListener('click', load);
  document.querySelector('#close-comparison')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', onClose);
  setSplit(50);
  return {
    open() { dialog.showModal(); void load(); },
    setSplit,
    get split() { return slider.valueAsNumber; },
    get ready() { return ready; },
  };
}
