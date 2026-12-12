import './dialog.css';

// Both optical experiments live above the paused atlas. Only explicit user
// dismissal notifies the launcher; host abort, repeated disposal and native
// focus return must also work during an in-flight image load or animation.
export function createOpticsDialog({ signal, onClose, id, title, eyebrow, content }) {
  const lifetime = new AbortController();
  const events = { signal: lifetime.signal };
  const dialog = document.createElement('dialog');
  dialog.className = 'optics-dialog';
  dialog.id = id;
  dialog.setAttribute('aria-labelledby', id + '-heading');
  dialog.innerHTML = `
    <header class="optics-heading">
      <div><small>${eyebrow}</small><h2 id="${id}-heading">${title}</h2></div>
      <button type="button" data-dismiss autofocus aria-label="关闭${title}">×</button>
    </header>
    <div class="optics-scroll">${content}</div>`;
  function dispose() {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    if (dialog.open) dialog.close();
    dialog.remove();
  }
  function dismiss(event) {
    event.preventDefault();
    if (lifetime.signal.aborted) return;
    dispose();
    onClose?.();
  }
  dialog.querySelector('[data-dismiss]').addEventListener('click', dismiss, events);
  dialog.addEventListener('cancel', dismiss, events);
  dialog.addEventListener('close', dismiss, events);
  dialog.addEventListener('keydown', event => event.stopPropagation(), events);
  signal?.addEventListener('abort', dispose, { once: true, ...events });
  if (signal?.aborted) dispose();
  else {
    document.body.append(dialog);
    dialog.showModal();
  }
  return { dialog, events, dispose };
}

// Don't advance a time comparison while this tab is hidden.
export function makePlayback({ button, events, speed, advance, render }) {
  let previous, frameId = 0;
  function tick(now) {
    const delta = (now - previous) / 1000;
    previous = now;
    if (advance(Math.min(0.15, delta) * speed())) frameId = requestAnimationFrame(tick);
    else stop();
  }
  function stop() {
    cancelAnimationFrame(frameId);
    frameId = 0;
    render(false);
  }
  button.addEventListener('click', () => {
    if (frameId) return stop();
    previous = performance.now();
    render(true);
    frameId = requestAnimationFrame(tick);
  }, events);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); }, events);
  events.signal.addEventListener('abort', stop, { once: true });
  return stop;
}
