import './scale-comparator.css';
import {
  SCALE_PRESETS,
  compareBodies,
  formatDistanceKm,
  formatLightTime,
  formatAngularSize,
} from './scale-comparator-model.js';

const IMAGE_CACHE = new Map();

function loadBodyImage(url, onReady) {
  if (!url) return null;
  const cached = IMAGE_CACHE.get(url);
  if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => onReady?.();
  img.src = url;
  IMAGE_CACHE.set(url, img);
  return null;
}

function niceKilometers(rawKm) {
  if (!Number.isFinite(rawKm) || rawKm <= 0) return 1000;
  const exp = Math.floor(Math.log10(rawKm));
  const base = 10 ** exp;
  const frac = rawKm / base;
  const mult = frac < 1.5 ? 1 : frac < 3.5 ? 2 : frac < 7.5 ? 5 : 10;
  return mult * base;
}

function formatRatio(value) {
  if (!Number.isFinite(value)) return '—';
  const ratio = value >= 1 ? value : 1 / value;
  const text = ratio >= 1000 ? Math.round(ratio).toLocaleString('en-US')
    : ratio >= 10 ? ratio.toFixed(1) : ratio.toFixed(2);
  return value >= 1 ? `${text} : 1` : `1 : ${text}`;
}

export function createScaleComparator({ bodies, getFrame, getDate, getTextureUrl, onClose }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'scale-comparator-dialog';
  dialog.className = 'scale-dialog';
  dialog.setAttribute('aria-labelledby', 'scale-comparator-title');
  dialog.innerHTML = `
    <div class="scale-shell">
      <header class="scale-header">
        <div class="scale-header-copy">
          <span class="scale-eyebrow">TRUE PHYSICAL SCALE // 1:1 TELEMETRY</span>
          <h2 id="scale-comparator-title">真实物理尺度与实时测距对比</h2>
        </div>
        <button type="button" class="scale-close" aria-label="关闭尺度对比">×</button>
      </header>
      <div class="scale-controls">
        <div class="scale-pickers">
          <label class="scale-picker"><span>天体 A</span><select id="scale-select-a" aria-label="选择天体 A"></select></label>
          <button type="button" class="scale-btn" id="scale-swap" aria-label="对调两个天体">⇄ 对调</button>
          <label class="scale-picker"><span>天体 B</span><select id="scale-select-b" aria-label="选择天体 B"></select></label>
          <button type="button" class="scale-btn" id="scale-rings-toggle" aria-pressed="true">含行星环</button>
        </div>
        <div class="scale-presets" role="group" aria-label="经典尺度对照"></div>
      </div>
      <div class="scale-stage-wrap">
        <canvas class="scale-canvas" aria-label="按真实物理直径 1:1 绘制的双天体对比画布"></canvas>
        <div class="scale-stage-hud">
          <div class="scale-bar-pill" id="scale-bar-readout">1:1 真实物理直径</div>
          <div class="scale-stage-tools">
            <button type="button" class="scale-btn" id="scale-focus-small">聚焦较小天体</button>
            <button type="button" class="scale-btn" id="scale-fit-both">全景适配</button>
            <button type="button" class="scale-btn" id="scale-zoom-out" aria-label="缩小画布">−</button>
            <button type="button" class="scale-btn" id="scale-zoom-in" aria-label="放大画布">+</button>
          </div>
        </div>
      </div>
      <section class="scale-telemetry" aria-label="物理参数与实时星历测距">
        <dl class="scale-metrics" id="scale-metrics"></dl>
        <p class="scale-footnote" id="scale-footnote"></p>
      </section>
    </div>
  `;
  document.body.append(dialog);

  const $ = (sel) => dialog.querySelector(sel);
  const selectA = $('#scale-select-a');
  const selectB = $('#scale-select-b');
  const presetsHost = $('.scale-presets');
  const canvas = $('.scale-canvas');
  const ctx = canvas.getContext('2d');
  const metricsHost = $('#scale-metrics');
  const footnote = $('#scale-footnote');
  const barReadout = $('#scale-bar-readout');
  const ringsBtn = $('#scale-rings-toggle');

  const bodyById = new Map(bodies.map(b => [b.id, b]));
  for (const select of [selectA, selectB]) {
    for (const body of bodies) {
      const opt = document.createElement('option');
      opt.value = body.id;
      opt.textContent = `${body.name} · ${body.english}`;
      select.append(opt);
    }
  }

  let idA = 'jupiter';
  let idB = 'earth';
  let includeRings = true;
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let opener = null;
  let disposed = false;
  let raf = 0;
  let drag = null;

  const presetButtons = SCALE_PRESETS.map((preset) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scale-preset';
    btn.dataset.preset = preset.id;
    btn.textContent = preset.label;
    btn.addEventListener('click', () => {
      idA = preset.a;
      idB = preset.b;
      selectA.value = idA;
      selectB.value = idB;
      resetCamera();
      syncAll();
    });
    presetsHost.append(btn);
    return { preset, btn };
  });

  function resetCamera() {
    zoom = 1;
    panX = 0;
    panY = 0;
  }

  function effectiveExtentKm(dim) {
    return includeRings && dim.ringOuterKm > dim.equatorialKm ? dim.ringOuterKm : dim.equatorialKm;
  }

  function layoutGeometry(comp, width, height) {
    const extA = effectiveExtentKm(comp.a);
    const extB = effectiveExtentKm(comp.b);
    const gapKm = Math.max(extA, extB) * 0.14;
    const totalWidthKm = (extA + extB) * 2 + gapKm;
    const maxHeightKm = Math.max(comp.a.polarKm, comp.b.polarKm, extA * 0.36, extB * 0.36) * 2;
    const narrow = width < 520;
    const padX = Math.max(narrow ? 22 : 36, width * 0.07);
    const padY = Math.max(narrow ? 76 : 62, height * (narrow ? 0.27 : 0.21));
    const basePxPerKm = Math.min((width - padX * 2) / totalWidthKm, (height - padY * 2) / maxHeightKm);
    const pxPerKm = basePxPerKm * zoom;
    const centerAxKm = -(totalWidthKm / 2) + extA;
    const centerBxKm = (totalWidthKm / 2) - extB;
    return {
      pxPerKm,
      basePxPerKm,
      ax: width / 2 + centerAxKm * pxPerKm + panX,
      bx: width / 2 + centerBxKm * pxPerKm + panX,
      cy: height * (narrow ? 0.31 : 0.43) + panY,
      centerAxKm,
      centerBxKm,
    };
  }

  function focusSmaller() {
    const comp = compareBodies(idA, idB, getFrame?.());
    if (!comp) return;
    const width = canvas.clientWidth || 720;
    const height = canvas.clientHeight || 340;
    const smallerIsB = comp.b.equatorialKm <= comp.a.equatorialKm;
    const smallR = smallerIsB ? comp.b.equatorialKm : comp.a.equatorialKm;
    const bigExt = effectiveExtentKm(smallerIsB ? comp.a : comp.b);
    const smallExt = effectiveExtentKm(smallerIsB ? comp.b : comp.a);
    const gapKm = Math.max(bigExt, smallExt) * 0.14;
    const totalWidthKm = (bigExt + smallExt) * 2 + gapKm;
    const maxHeightKm = Math.max(comp.a.polarKm, comp.b.polarKm, bigExt * 0.36, smallExt * 0.36) * 2;
    const padX = Math.max(36, width * 0.08);
    const padY = Math.max(46, height * 0.16);
    const basePxPerKm = Math.min((width - padX * 2) / totalWidthKm, (height - padY * 2) / maxHeightKm);
    const targetSmallPx = Math.min(width, height) * 0.22;
    zoom = Math.max(1, Math.min(260, targetSmallPx / Math.max(1e-6, smallR * basePxPerKm)));
    const pxPerKm = basePxPerKm * zoom;
    const smallCenterKm = smallerIsB ? (totalWidthKm / 2 - smallExt) : (-(totalWidthKm / 2) + smallExt);
    panX = -smallCenterKm * pxPerKm + (smallerIsB ? width * 0.12 : -width * 0.12);
    panY = 0;
    scheduleDraw();
  }

  function drawRingHalf(cx, cy, dim, pxPerKm, backHalf) {
    if (!includeRings || !dim.ringRegions.length) return;
    const tilt = 0.28;
    ctx.save();
    ctx.beginPath();
    if (backHalf) {
      ctx.rect(0, 0, canvas.clientWidth, cy);
    } else {
      ctx.rect(0, cy, canvas.clientWidth, canvas.clientHeight - cy);
    }
    ctx.clip();
    for (const region of dim.ringRegions) {
      const rIn = region.inner * pxPerKm;
      const rOut = region.outer * pxPerKm;
      if (rOut < 1.5) continue;
      const mid = (rIn + rOut) / 2;
      const bandW = Math.max(1, rOut - rIn);
      const alpha = Math.min(0.75, 0.14 + Math.min(1, region.tau) * 0.56);
      ctx.beginPath();
      ctx.ellipse(cx, cy, mid, mid * tilt, 0, 0, Math.PI * 2);
      ctx.strokeStyle = dim.id === 'saturn'
        ? `rgba(222, 206, 176, ${alpha.toFixed(3)})`
        : `rgba(176, 204, 232, ${(alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = bandW;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBody(cx, cy, dim, bodyMeta, pxPerKm, sideLabel) {
    const rx = dim.equatorialKm * pxPerKm;
    const ry = dim.polarKm * pxPerKm;
    const visibleRx = Math.max(1.5, rx);
    const visibleRy = Math.max(1.5, ry);

    drawRingHalf(cx, cy, dim, pxPerKm, true);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, visibleRx, visibleRy, 0, 0, Math.PI * 2);
    ctx.clip();

    const texUrl = getTextureUrl?.(dim.id);
    const img = loadBodyImage(texUrl, scheduleDraw);
    if (img && visibleRx >= 4) {
      // Draw central front hemisphere slice of the equirectangular map cleanly
      const sw = img.naturalWidth * 0.52;
      const sx = img.naturalWidth * 0.24;
      ctx.drawImage(img, sx, 0, sw, img.naturalHeight, cx - visibleRx, cy - visibleRy, visibleRx * 2, visibleRy * 2);
    } else {
      ctx.fillStyle = bodyMeta?.color || '#9ab0c8';
      ctx.fillRect(cx - visibleRx, cy - visibleRy, visibleRx * 2, visibleRy * 2);
    }

    // Subtle 3D spherical lighting gradient (sunlit left-upper limb, soft night terminator)
    if (dim.id !== 'sun' && visibleRx >= 3) {
      const grad = ctx.createRadialGradient(
        cx - visibleRx * 0.34, cy - visibleRy * 0.28, visibleRx * 0.12,
        cx, cy, visibleRx * 1.15,
      );
      grad.addColorStop(0, 'rgba(255,255,255,0.12)');
      grad.addColorStop(0.62, 'rgba(0,0,0,0.06)');
      grad.addColorStop(1, 'rgba(2,5,12,0.72)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - visibleRx, cy - visibleRy, visibleRx * 2, visibleRy * 2);
    } else if (dim.id === 'sun') {
      const grad = ctx.createRadialGradient(cx, cy, visibleRx * 0.65, cx, cy, visibleRx);
      grad.addColorStop(0, 'rgba(255,244,200,0)');
      grad.addColorStop(1, 'rgba(255,140,40,0.42)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - visibleRx, cy - visibleRy, visibleRx * 2, visibleRy * 2);
    }
    ctx.restore();

    // Subtle outline & reticle when tiny (< 8 px) so small moons never vanish visually
    if (rx < 6) {
      ctx.save();
      ctx.strokeStyle = '#fc3d21';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(9, visibleRx + 5), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, cy, visibleRx, visibleRy, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawRingHalf(cx, cy, dim, pxPerKm, false);

    // Label beneath body
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const labelX = Math.max(76, Math.min(w - 76, cx));
    const labelY = Math.min(h - 52, Math.max(28, cy + Math.max(visibleRy, 14) + 22));
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '600 13px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f4f7fb';
    ctx.fillText(`${sideLabel} · ${bodyMeta?.name || dim.id}`, labelX, labelY);
    ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#9dc3ea';
    const diamText = `赤道直径 ${(dim.equatorialKm * 2).toLocaleString('en-US', { maximumFractionDigits: 1 })} km`;
    ctx.fillText(diamText, labelX, labelY + 15);
    ctx.restore();
  }

  function draw() {
    raf = 0;
    if (disposed || !dialog.open) return;
    const comp = compareBodies(idA, idB, getFrame?.());
    if (!comp) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const layout = layoutGeometry(comp, width, height);
    const { pxPerKm, ax, bx, cy } = layout;

    // Subtle measurement grid
    const barKm = niceKilometers(110 / Math.max(1e-9, pxPerKm));
    const gridPx = barKm * pxPerKm;
    if (gridPx >= 28 && gridPx <= 320) {
      ctx.save();
      ctx.strokeStyle = 'rgba(157, 195, 234, 0.07)';
      ctx.lineWidth = 1;
      for (let x = ((width / 2 + panX) % gridPx); x < width; x += gridPx) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
      }
      for (let y = (cy % gridPx); y < height; y += gridPx) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
      }
      ctx.restore();
    }

    // Equatorial center hairline
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(width, cy);
    ctx.stroke();
    ctx.restore();

    drawBody(ax, cy, comp.a, bodyById.get(idA), pxPerKm, 'A');
    drawBody(bx, cy, comp.b, bodyById.get(idB), pxPerKm, 'B');

    // Scale bar HUD
    const barPx = Math.round(barKm * pxPerKm);
    barReadout.innerHTML = `<span style="display:inline-block;width:${Math.max(24, Math.min(180, barPx))}px;height:2px;background:#fc3d21;vertical-align:middle"></span><span>${barKm.toLocaleString('en-US')} km · ${zoom.toFixed(zoom >= 10 ? 0 : 1)}×</span>`;
  }

  function scheduleDraw() {
    if (!raf && !disposed && dialog.open) raf = requestAnimationFrame(draw);
  }

  function syncMetrics() {
    const comp = compareBodies(idA, idB, getFrame?.());
    if (!comp) return;
    const metaA = bodyById.get(idA);
    const metaB = bodyById.get(idB);
    const activePreset = SCALE_PRESETS.find(p => (p.a === idA && p.b === idB) || (p.a === idB && p.b === idA));
    for (const { preset, btn } of presetButtons) {
      btn.setAttribute('aria-pressed', String(preset.id === activePreset?.id));
    }
    const utc = getDate ? new Date(getDate()).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
    const oblateNote = (d, name) => d.oblateness > 0.005 ? `${name}扁率 ${(d.oblateness * 100).toFixed(1)}%` : `${name}近球形`;

    metricsHost.innerHTML = `
      <div class="scale-metric">
        <dt>赤道直径比 (A : B)</dt>
        <dd>${formatRatio(comp.diameterRatio)}</dd>
        <small>体积比约 ${formatRatio(comp.volumeRatio)} · ${oblateNote(comp.a, metaA?.name || idA)}</small>
      </div>
      <div class="scale-metric">
        <dt>此刻星历中心间距</dt>
        <dd>${formatDistanceKm(comp.distanceKm)}</dd>
        <small>${comp.distanceLunar !== null ? `约地月均距 ${comp.distanceLunar >= 10 ? comp.distanceLunar.toFixed(0) : comp.distanceLunar.toFixed(2)} 倍 · ${utc}` : utc}</small>
      </div>
      <div class="scale-metric">
        <dt>单程光行时 / 无线电往返</dt>
        <dd>${formatLightTime(comp.oneWayLightSec)}</dd>
        <small>双向通信延迟 ${formatLightTime(comp.roundTripLightSec)}</small>
      </div>
      <div class="scale-metric">
        <dt>此刻互望真实视直径</dt>
        <dd>${metaA?.name}望${metaB?.name}：${formatAngularSize(comp.angularBFromA)}</dd>
        <small>${metaB?.name}望${metaA?.name}：${formatAngularSize(comp.angularAFromB)}</small>
      </div>
    `;
    const presetLine = activePreset ? `${activePreset.note} ` : '';
    footnote.textContent = `${presetLine}尺寸取自项目统一物理定义（A：${comp.a.radiusLabel}，B：${comp.b.radiusLabel}）。${comp.modelNote}`;
  }

  function syncAll() {
    ringsBtn.setAttribute('aria-pressed', String(includeRings));
    syncMetrics();
    scheduleDraw();
  }

  const events = new AbortController();
  const listen = (el, type, fn) => el.addEventListener(type, fn, { signal: events.signal });

  listen(selectA, 'change', () => { idA = selectA.value; resetCamera(); syncAll(); });
  listen(selectB, 'change', () => { idB = selectB.value; resetCamera(); syncAll(); });
  listen($('#scale-swap'), 'click', () => {
    [idA, idB] = [idB, idA];
    selectA.value = idA;
    selectB.value = idB;
    resetCamera();
    syncAll();
  });
  listen(ringsBtn, 'click', () => { includeRings = !includeRings; syncAll(); });
  listen($('#scale-fit-both'), 'click', () => { resetCamera(); scheduleDraw(); });
  listen($('#scale-focus-small'), 'click', () => focusSmaller());
  listen($('#scale-zoom-in'), 'click', () => { zoom = Math.min(260, zoom * 1.6); scheduleDraw(); });
  listen($('#scale-zoom-out'), 'click', () => { zoom = Math.max(0.5, zoom / 1.6); scheduleDraw(); });

  listen(canvas, 'wheel', (event) => {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.2 : 1 / 1.2;
    zoom = Math.max(0.5, Math.min(260, zoom * factor));
    scheduleDraw();
  });
  listen(canvas, 'pointerdown', (event) => {
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, px: panX, py: panY };
    canvas.setPointerCapture(event.pointerId);
  });
  listen(canvas, 'pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    panX = drag.px + (event.clientX - drag.x);
    panY = drag.py + (event.clientY - drag.y);
    scheduleDraw();
  });
  const endDrag = (event) => { if (drag && event.pointerId === drag.id) drag = null; };
  listen(canvas, 'pointerup', endDrag);
  listen(canvas, 'pointercancel', endDrag);

  const resizeObserver = new ResizeObserver(() => scheduleDraw());
  resizeObserver.observe(canvas);

  function close() {
    if (dialog.open) dialog.close();
    if (opener?.isConnected && opener.checkVisibility?.()) opener.focus({ preventScroll: true });
    onClose?.();
  }
  listen($('.scale-close'), 'click', close);
  listen(dialog, 'cancel', (event) => { event.preventDefault(); close(); });
  listen(dialog, 'click', (event) => { if (event.target === dialog) close(); });

  return {
    get open() { return dialog.open; },
    show({ a = null, b = null, source = null } = {}) {
      if (disposed) return;
      opener = source || (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      if (a && bodyById.has(a)) {
        idA = a;
        idB = (b && bodyById.has(b)) ? b : (a === 'earth' ? 'sun' : 'earth');
      } else if (b && bodyById.has(b)) {
        idB = b;
      }
      selectA.value = idA;
      selectB.value = idB;
      resetCamera();
      if (!dialog.open) dialog.showModal();
      syncAll();
      $('.scale-close').focus({ preventScroll: true });
    },
    refreshTelemetry() {
      if (dialog.open) syncMetrics();
    },
    close,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      events.abort();
      resizeObserver.disconnect();
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
