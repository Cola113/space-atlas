import { clamp } from './model.js';
import { eclipseAt, localSky } from './local-sky.js';
import { createSkyRenderer } from './sky-render.js';

const phaseName = sky => {
  if (sky.phase === 'total') return '全食 · 日冕显现';
  if (sky.covered === 0) return '完整日面';
  if (sky.phase === 'cover') return sky.gap < .14 ? '只剩一弯亮光' : '偏食 · 月球移入';
  return sky.gap < .14 ? '第一缕阳光回来了' : '偏食 · 月球移出';
};

// The big picture, the contact sheet and the locator globe share a single
// local exposure. Dragging anywhere on the sky works with one finger.
export function groundScene({ $, events, map, pause, onSeek }) {
  const canvas = $('.umbra-scene canvas'), strip = $('.umbra-film canvas');
  const slider = $('#umbra-phase'), caption = $('.umbra-caption');
  const clock = $('.umbra-clock'), duration = $('.umbra-duration'), cover = $('.umbra-cover');
  const renderer = createSkyRenderer(canvas, strip, () => paint());
  let site, sky, frames, active = false, position = 500;
  let pointer, startX, moved;
  const paint = () => {
    if (!active || events.signal.aborted) return;
    renderer.draw(sky);
    renderer.film(frames, sky, position/1000);
  };
  const resize = new ResizeObserver(paint);
  resize.observe(canvas);
  resize.observe(strip);
  events.signal.addEventListener('abort', () => {
    resize.disconnect();
    renderer.dispose();
  }, { once: true });

  function seek(value) {
    position = clamp(value, 0, 1000);
    if (!active) return;
    sky = localSky(site, position);
    const text = phaseName(sky);
    if (caption.textContent !== text) caption.textContent = text;
    clock.textContent = sky.time.toISOString().slice(11,19) + ' UTC';
    const percent = sky.covered * 100;
    cover.textContent = '日面遮挡 ' + (sky.phase === 'total' ? '100' : !percent ? '0'
      : percent < .1 ? '<0.1' : percent > 99.9 ? '>99.9' : percent.toFixed(1)) + '%';
    slider.value = Math.round(position);
    slider.setAttribute('aria-valuetext', [text, clock.textContent, cover.textContent].join('，'));
    canvas.setAttribute('aria-label', text + '，点击切换日食阶段，左右拖动改变时间');
    map.setTrack(sky.track);
    paint();
    onSeek();
  }
  const move = e => {
    const box = canvas.getBoundingClientRect();
    seek(1000*(e.clientX - box.left)/box.width);
  };
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    pause();
    pointer = e.pointerId;
    startX = e.clientX;
    moved = false;
    canvas.setPointerCapture(pointer);
  }, events);
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== pointer || (!moved && Math.abs(e.clientX-startX) < 4)) return;
    moved = true;
    move(e);
  }, events);
  canvas.addEventListener('pointerup', e => {
    if (e.pointerId !== pointer) return;
    if (moved) move(e);
    else seek(position < 400 ? 500 : position <= 600 ? 802 : 198);
    pointer = null;
  }, events);
  canvas.addEventListener('lostpointercapture', () => { pointer = null; }, events);
  slider.addEventListener('pointerdown', pause, events);
  slider.addEventListener('input', () => { pause(); seek(slider.valueAsNumber); }, events);
  return {
    get position() { return position; },
    seek,
    show(index) {
      active = true;
      if (site?.index !== index) {
        site = eclipseAt(index);
        const seconds = Math.round((site.end - site.begin) / 1000);
        duration.textContent = '全食约 ' + Math.floor(seconds / 60) + ' 分 ' + seconds % 60 + ' 秒';
        frames = Array.from({ length: 7 }, (_, i) => localSky(site, i*1000/6));
        position = 500;
      }
      seek(position);
    },
    hide() {
      active = false;
      map.setTrack(null);
    },
    snapshot: () => sky && ({ index: site.index, position, phase: sky.phase, covered: sky.covered,
      ut: sky.time.toISOString(), altitude: sky.altitude, ratio: sky.ratio }),
  };
}
