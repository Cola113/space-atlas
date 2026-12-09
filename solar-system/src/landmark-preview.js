import { SONGBIRD_COPY } from './easter-eggs/songbird-2077.js';
import { getPhotosForLandmark } from './landmark-photos.js';
import panoramaPreviews from './surface/panorama-previews.json';
import { optimizedPanoramas } from './texture-variants.js';

const hoverDelay = 1000;
const slideDuration = 3000;
const margin = 12;
const gap = 8;

// Bounds in thumbnail pixels for a single view without printed captions or adjacent panels.
// The photo gallery still shows the original compositions and attribution.
const photoBounds = {
  PIA11237: [0, 0, 640, 610],
  PIA18143: [0, 0, 640, 608],
  PIA21836: [0, 0, 640, 610],
  PIA18167: [0, 0, 614, 608],
  GSFC_20171208_Archive_e000923: [0, 0, 640, 615],
  GSFC_20171208_Archive_e001586: [77, 52, 221, 172],
  PIA22590: [92, 112, 548, 500],
  PIA00607: [225, 167, 423, 391],
  PIA03997: [0, 86, 640, 583],
  PIA21443: [58, 27, 308, 268],
  'Hubble’s_Ultraviolet_Observations_of_Ganymede_in_1998_(2021-033).png': [12, 41, 315, 312],
  PIA06415: [0, 0, 475, 359],
  "Clear_and_Hazy_Gas_Layers_in_Uranus'_Atmosphere_(1996-15-414).jpg": [26, 7, 634, 400],
  'Hubble_Discovers_Dark_Cloud_in_the_Atmosphere_of_Uranus_(opo0647a).jpg': [18, 28, 371, 400],
  PIA01286: [305, 72, 628, 212],
  PIA01285: [0, 0, 212, 234],
  PIA21025: [30, 12, 383, 244],
  PIA20694: [394, 109, 607, 337],
};

async function loadImage(url) {
  const image = new Image();
  image.alt = '';
  image.src = url;
  await image.decode();
  return image;
}

async function loadPhoto({ sourceId, thumbUrl }) {
  const image = await loadImage(thumbUrl);
  const bounds = photoBounds[sourceId];
  if (!bounds) return image;
  const [left, top, right, bottom] = bounds;
  const canvas = document.createElement('canvas');
  canvas.width = right - left;
  canvas.height = bottom - top;
  canvas.getContext('2d').drawImage(image, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function cropTerrain(panorama, site, heading) {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 270;
  const context = canvas.getContext('2d');
  context.fillStyle = '#0b101a';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const { naturalWidth: width, naturalHeight: height } = panorama;
  // The terrain texture is equirectangular. Keep the horizon near the top and wrap at the seam.
  const fraction = (heading - site.panoramaCenter - 45) / 360 + 0.5;
  const left = (fraction - Math.floor(fraction)) * width;
  const top = (0.5 - 12 / 180) * height;
  const span = width / 4;
  const band = height * 50.625 / 180;
  const first = Math.min(span, width - left);
  const split = canvas.width * first / span;
  context.drawImage(panorama, left, top, first, band, 0, 0, split, canvas.height);
  if (first < span) {
    context.drawImage(panorama, 0, top, span - first, band, split, 0, canvas.width - split, canvas.height);
  }
  return canvas;
}

async function getSlides({ site, feature }, bodyId) {
  if (site) {
    const url = site.mobileTexture || site.texture;
    const panorama = await loadImage(panoramaPreviews[url] || optimizedPanoramas[url] || url);
    return [0, -90, 90].map(offset => () => cropTerrain(panorama, site, site.initialHeading + offset));
  }
  if (feature.id === 'crystal-palace-l1') {
    return [() => loadImage(SONGBIRD_COPY.crystalPalace2077.badge)];
  }
  const photos = await getPhotosForLandmark(bodyId, feature.id);
  return photos.map(photo => () => loadPhoto(photo));
}

function previewPosition(anchor, { width, height, reserved, occupied }) {
  const obstacles = [...reserved, ...occupied.map(entry => entry.full)];
  const align = (start, end, extent, size, leading, trailing) => {
    const min = Math.max(margin, start - size + gap);
    const max = Math.min(extent - size - margin, end - gap);
    const center = (start + end - size) / 2;
    const centered = Math.max(min, Math.min(center, max));
    // Slide along the marker's edge to clear nearby controls without obscuring the marker.
    return [centered, ...obstacles.flatMap(rect => [rect[leading] - size - 2, rect[trailing] + 2])]
      .filter(value => value >= min && value <= max)
      .sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
  };
  for (const cardWidth of [256, 208, 176]) {
    const cardHeight = Math.ceil(cardWidth * 9 / 16);
    const horizontal = align(anchor.left, anchor.right, width, cardWidth, 'left', 'right');
    const vertical = align(anchor.top, anchor.bottom, height, cardHeight, 'top', 'bottom');
    for (const [left, top] of [
      ...horizontal.map(x => [x, anchor.top - gap - cardHeight]),
      ...horizontal.map(x => [x, anchor.bottom + gap]),
      ...vertical.map(y => [anchor.right + gap, y]),
      ...vertical.map(y => [anchor.left - gap - cardWidth, y]),
    ]) {
      const right = left + cardWidth;
      const bottom = top + cardHeight;
      if (left < margin || top < margin || right > width - margin || bottom > height - margin) continue;
      if (obstacles.some(rect => left < rect.right && right > rect.left && top < rect.bottom && bottom > rect.top)) continue;
      return { left, top, width: cardWidth };
    }
  }
  return null;
}

export function createLandmarkPreview(container) {
  const element = document.createElement('div');
  element.className = 'landmark-preview';
  element.setAttribute('aria-hidden', 'true');
  element.hidden = true;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  let hover;
  let layout;

  function close() {
    if (!hover) return;
    clearTimeout(hover.timer);
    hover = null;
    element.hidden = true;
    element.replaceChildren();
  }

  function place() {
    const { marker } = hover;
    const position = marker.bounds && layout && previewPosition(marker.bounds, layout);
    if (!position) return false;
    element.style.width = `${position.width}px`;
    element.style.transform = `translate(${position.left}px, ${position.top}px)`;
    return true;
  }

  async function showSlide(session) {
    const { slides } = session;
    for (let offset = 1; offset <= slides.length; offset++) {
      const index = (session.index + offset) % slides.length;
      if (index === session.index) return;
      let frame;
      try { frame = await slides[index](); }
      catch {
        if (hover !== session) return;
        continue;
      }
      if (hover !== session) return;
      session.timer = setTimeout(() => {
        if (!place()) { close(); return; }
        element.replaceChildren(frame);
        element.hidden = false;
        session.index = index;
        if (slides.length > 1 && !reducedMotion.matches) {
          session.timer = setTimeout(() => void showSlide(session), slideDuration);
        }
      }, Math.max(0, session.showAfter - performance.now()));
      return;
    }
    close();
  }

  function bind(marker, bodyId) {
    const { button } = marker;
    button.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse' || event.buttons || !marker.visible || button.disabled) return;
      close();
      const session = { marker, showAfter: performance.now() + hoverDelay, index: -1 };
      hover = session;
      // Give a passing cursor time to leave, then load while the hover delay runs.
      session.timer = setTimeout(async () => {
        try { session.slides = await getSlides(marker, bodyId); }
        catch { if (hover === session) close(); return; }
        if (hover === session) void showSlide(session);
      }, 250);
    });
    button.addEventListener('pointerleave', () => { if (hover?.marker === marker) close(); });
    button.addEventListener('pointerdown', close);
  }

  const options = { signal: listeners.signal };
  window.addEventListener('blur', close, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) close(); }, options);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); }, options);
  reducedMotion.addEventListener('change', close, options);
  container.append(element);

  return {
    element,
    bind,
    close,
    closeLanding() { if (hover?.marker.site) close(); },
    update(nextLayout) {
      layout = nextLayout;
      if (!hover) return;
      if (!hover.marker.visible || (!element.hidden && !place())) close();
    },
    dispose() { close(); listeners.abort(); },
  };
}
