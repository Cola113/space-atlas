import './viewer.css';

// A private clock: no changes to orbit dates, camera targets, or shared
// playback state. The launcher keeps the original view suspended until close.
export function createViewer({ signal, onClose }, config) {
  const dialog = document.createElement('dialog');
  dialog.id = 'sky-lab-dialog';
  dialog.dataset.lab = config.id;
  dialog.setAttribute('aria-labelledby', 'sl-title');
  dialog.innerHTML = `
    <header class="sl-head">
      <div class="sl-heading"><span>${config.eyebrow}</span><h2 id="sl-title">${config.title}</h2></div>
      <button type="button" class="sl-info" aria-controls="sl-notes" aria-expanded="false">原理与来源</button>
      <button type="button" class="sl-close" aria-label="关闭${config.title}" autofocus>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5L19 19M19 5L5 19"/></svg>
      </button>
    </header>
    <section class="sl-main">
      <div class="sl-stage">${config.stage}</div>
      <div class="sl-deck">
        <div class="sl-hint">${config.hint}</div>
        <div class="sl-options">${config.options}</div>
        <div class="sl-now"><strong></strong><small></small></div>
        <div class="sl-scrub">
          <div class="sl-track">
            <input type="range" min="0" max="${config.max}" step="1" value="${config.initial}" aria-label="${config.label}">
            ${(config.ticks || []).map(day => `<i aria-hidden="true" style="left:${day / config.max * 100}%"></i>`).join('')}
          </div>
          <div class="sl-limits" aria-hidden="true"><span>${config.start}</span><span>${config.end}</span></div>
        </div>
        <div class="sl-transport">
          <button type="button" class="sl-back" aria-label="${config.previous || '前一天'}">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 5L8 12L15 19"/></svg>
          </button>
          <button type="button" class="sl-play" aria-label="播放">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 4L20 12L7 20Z"/></svg>
          </button>
          <button type="button" class="sl-next" aria-label="${config.next || '后一天'}">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 5L16 12L9 19"/></svg>
          </button>
        </div>
      </div>
    </section>
    <section id="sl-notes" tabindex="0" hidden>
      <div>${config.notes}
        <p class="sl-references">${config.links.map(([url, text]) =>
          `<a href="${url}" target="_blank" rel="noopener noreferrer">${text} ↗</a>`).join('')}</p>
        <button type="button" class="sl-return">回到实验</button>
      </div>
    </section>`;

  const $ = selector => dialog.querySelector(selector);
  const range = $('.sl-track input'), play = $('.sl-play'), notes = $('#sl-notes');
  const local = new AbortController();
  let draw, selected = config.initial, raf = 0, playFrom = 0, playStart = 0;
  let playing = false, disposed = false, dirty = false;
  const resize = new ResizeObserver(() => update());
  function render() {
    if (disposed || !draw || !notes.hidden) return;
    range.value = String(selected);
    range.style.setProperty('--fill', `${selected / config.max * 100}%`);
    $('.sl-back').disabled = selected <= 0;
    $('.sl-next').disabled = selected >= config.max;
    const [label, detail] = draw(selected);
    $('.sl-now strong').textContent = label;
    $('.sl-now small').textContent = detail;
    range.setAttribute('aria-valuetext', `${label} · ${detail}`);
  }
  function tick(now) {
    raf = 0;
    if (disposed) return;
    if (playing) {
      const elapsed = Math.max(0, now - playStart);
      const day = Math.min(config.max, Math.round(playFrom + elapsed * config.max / config.duration));
      // Daily ephemerides: paint new observations only, not 60/120 copies
      // of the same disc. A resize or a new star catalogue still redraws.
      if (selected !== day) { selected = day; dirty = true; }
      if (selected >= config.max) stop();
      else raf = requestAnimationFrame(tick);
    }
    if (dirty) { dirty = false; render(); }
  }
  function update() {
    dirty = true;
    if (!disposed && !raf) raf = requestAnimationFrame(tick);
  }
  function stop() {
    if (!playing) return;
    playing = false;
    play.setAttribute('aria-label', '播放');
    play.querySelector('path').setAttribute('d', 'M7 4L20 12L7 20Z');
  }
  function togglePlay() {
    if (playing) return stop();
    playFrom = selected >= config.max ? 0 : selected;
    playStart = performance.now();
    playing = true;
    play.setAttribute('aria-label', '暂停');
    play.querySelector('path').setAttribute('d', 'M6 5H10V19H6ZM14 5H18V19H14Z');
    update();
  }
  function seek(value) {
    if (!Number.isFinite(value)) return;
    stop();
    selected = Math.min(config.max, Math.max(0, Math.round(value)));
    update();
  }
  function toggleInfo() {
    stop();
    const open = notes.hidden;
    notes.hidden = !open;
    $('.sl-main').hidden = open;
    $('.sl-info').setAttribute('aria-expanded', String(open));
    $('.sl-info').textContent = open ? '返回实验' : '原理与来源';
    if (open) { notes.scrollTop = 0; notes.focus(); }
    else { $('.sl-info').focus(); update(); }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    playing = false;
    local.abort();
    cancelAnimationFrame(raf);
    resize.disconnect();
    signal?.removeEventListener('abort', dispose);
    if (dialog.open) dialog.close();
    dialog.remove();
  }
  function close() {
    if (disposed) return;
    dispose();
    onClose?.();
  }

  range.addEventListener('pointerdown', stop);
  range.addEventListener('input', () => seek(range.valueAsNumber));
  play.addEventListener('click', togglePlay);
  $('.sl-close').addEventListener('click', close);
  $('.sl-info').addEventListener('click', toggleInfo);
  $('.sl-return').addEventListener('click', toggleInfo);
  $('.sl-back').addEventListener('click', () => seek(selected - 1));
  $('.sl-next').addEventListener('click', () => seek(selected + 1));
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (notes.hidden) close(); else toggleInfo();
  });
  dialog.addEventListener('close', close);
  dialog.addEventListener('keydown', event => {
    // Do not pass the lab's +/- or Space shortcuts through to the orbit view.
    event.stopPropagation();
    if (event.target.tagName !== 'INPUT' && notes.hidden && ['ArrowRight', 'ArrowLeft'].includes(event.key)) {
      event.preventDefault();
      seek(selected + (event.key === 'ArrowRight' ? 1 : -1));
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  }, { signal: local.signal });

  return {
    $, stop, seek, update, signal: local.signal, get selected() { return selected; },
    open(onDraw, snapshot) {
      draw = onDraw;
      if (signal?.aborted) dispose();
      else {
        signal?.addEventListener('abort', dispose, { once: true });
        try {
          document.body.append(dialog);
          dialog.showModal();
          resize.observe(dialog);
          for (const canvas of dialog.querySelectorAll('canvas')) resize.observe(canvas);
          render();
        } catch (error) { dispose(); throw error; }
      }
      return {
        dispose,
        snapshot: () => ({ lab: config.id, selected, playing: playing && !disposed, disposed,
          ...snapshot(selected) }),
      };
    },
  };
}

// Explicit pointer capture keeps a scrub continuous across a canvas edge.
// A native slider supplies keyboard / assistive equivalents for all charts.
export function drag(canvas, callback) {
  let pointer = null;
  function move(event) {
    if (pointer !== event.pointerId) return;
    const { left, top, width, height } = canvas.getBoundingClientRect();
    callback(event.clientX - left, event.clientY - top, width, height, event.type === 'pointerdown');
  }
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    move(event);
  });
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('lostpointercapture', () => { pointer = null; });
}

export function nearest(points, x, y, previous) {
  let distance = Infinity, index = -1;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p) continue;
    const d = (p.x - x) ** 2 + (p.y - y) ** 2 + Math.min(30, Math.abs(previous - i)) * .25;
    if (d < distance) { index = i; distance = d; }
  }
  return index;
}
