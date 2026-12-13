import { createSurfaceView } from '../surface/SurfaceView.js';
import { resolveLandingSite, surfaceFrame, horizonAngles } from '../surface/geometry.js';
import { ECLIPSE_EPOCH, ECLIPSE_INTERVAL, ECLIPSE_SITES, eclipseBearing, exposedSun } from './phobos-geometry.js';
import { mountPair } from './phobos-pair.js';
import './phobos.css';

const { start, end } = ECLIPSE_INTERVAL;
const stations = ECLIPSE_SITES.map(resolveLandingSite);
const timeString = time => new Date(time).toISOString().slice(11, 19);

function exposedLabel(value) {
  if (value === 0) return '全遮';
  if (value === 1) return '全露';
  if (value < 0.01) return '<1%';
  if (value > 0.99) return '>99%';
  return Math.round(100 * value) + '%';
}

// The narrow bands on the timeline mark partial visibility at each site.
// Derive both contacts from the loaded ephemeris, not from the artwork.
function partialPhase(site, provider) {
  const contact = threshold => {
    let lo = start, hi = end;
    while (hi - lo > 125) {
      const t = Math.floor((hi + lo) / 2);
      if (exposedSun(surfaceFrame(site, new Date(t), provider)) >= threshold) hi = t;
      else lo = t;
    }
    return Math.round((hi + lo) / 2000) * 1000;
  };
  return [contact(1e-6), contact(1 - 1e-6)];
}

// Grade only the existing ray-marched limb shell. At close range the
// deliberately broad dust + ice layers otherwise sum to a flat white band.
// Keep the geometric occultation, stellar depth and solar radiance untouched.
function gradeLimb(material) {
  material.fragmentShader = material.fragmentShader.replace('#include <colorspace_fragment>', `
    float height = max(0., b - 1.);
    vec3 layer = mix(vec3(1.6, .46, .13), vec3(.13, .55, 1.35), smoothstep(.001, .012, height));
    float lightCone = exp(-max(0., 1. - cosTheta) * 36000.);
    float rim = exp(-height * 190.);
    gl_FragColor.rgb *= layer * (.75 + rim * 2.4 + lightCone * .7);
    gl_FragColor.a = min(.76, gl_FragColor.a * (.9 + rim * .35));
    gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(.94, .78, .85));
    #include <colorspace_fragment>
  `);
}

// A straight limb across a circular thumbnail conveys visible *area*,
// not flux. Invert the circular-segment area; never feed this glyph
// back to the oblate-Mars eclipse or the camera.
function coveredHeight(fraction) {
  let low = -1, high = 1;
  for (let i = 0; i < 13; i++) {
    const h = (low + high) / 2;
    const area = (Math.acos(h) - h * Math.sqrt(1 - h*h)) / Math.PI;
    if (area < fraction) high = h; else low = h;
  }
  return (50 + 25*(low + high)).toFixed(2) + '%';
}

function eclipseObservation() {
  let draw = () => {};
  let state = null;
  return {
    interval: ECLIPSE_INTERVAL, stations: ECLIPSE_SITES, maxZoom: 48, hazeExposure: 0.115, gradeLimb,
    visibility: exposedSun,
    snapshot: () => state,
    draw(view) { draw(view); },
    mount({ root, clock, provider, listen, switchStation, notice, redraw, look, frame }) {
      root.classList.add('phobos-eclipse');
      const $ = selector => root.querySelector(selector);
      const contacts = stations.map(site => partialPhase(site, provider));
      const offset = Math.round((contacts[1][0] - contacts[0][0]) / 1000);
      $('.surface-mode').hidden = true;
      $('.surface-location h1').firstChild.textContent = '火卫一日食';
      $('.surface-exit span').textContent = '返回实验室';
      $('.surface-exit').setAttribute('aria-label', '返回实验室');
      $('.surface-location p').textContent = '地表重绘 · 扁球遮挡模拟，非精密预报';
      $('.surface-location').insertAdjacentHTML('beforeend', '<div class="pe-phase"></div>');
      $('.surface-header').insertAdjacentHTML('beforeend', `
        <span class="pe-title">火卫一看火星遮日<small>2 号站晚约 ${offset} 秒见光 · 模拟</small></span>
        <button type="button" class="lab-more-toggle" aria-expanded="false">到站看</button>
        <div class="pe-lens">
          <button type="button" data-pe="sky">看全景</button>
          <button type="button" data-pe="focus">对准日缘</button>
        </div>`);
      $('.surface-header').append($('.surface-info-button'));
      $('.surface-description').insertAdjacentHTML('beforebegin', `
        <div class="pe-story">
          <h3>同一秒，两处天光</h3>
          <p>从火卫一的两个落点看，火星的边缘相对太阳略有偏移。311°E 先看见第一线阳光，60°E 约晚 ${offset} 秒。两处从初露到完全露出各约 26 秒。</p>
          <p>双窗共用同一时刻。上缘、下缘各自朝向正上或正下取景，虚线仅标出被挡住的太阳轮廓。日面外观取自 <a href="https://sdo.gsfc.nasa.gov/assets/img/browse/2024/04/08/20240408_184038_4096_HMII.jpg" target="_blank" rel="noreferrer">NASA / SDO 2024 年 4 月 8 日 HMI 影像</a>，经裁切和暖色映射，黑子位置不代表模拟当天。为方便比较，两个窗口一起变焦，火星边缘的倾角、光晕和色彩为增强示意。点画面切换阶段，左右拖动可对照同一秒；「到站看」进入可自由转向、缩放的原地观测。</p>
          <p>两条色带是太阳部分露出的时间段。切换落点会暂停在同一时刻，点时间回到 00:39:00。可在天空拖动、滚轮或双指缩放，点「对准日缘」重新取景。</p>
          <p>1 号站在 311°E，2 号站在 60°E。小太阳按露出面积示意，以直边代替火星弧线。百分比为太阳圆面未被火星遮住的面积，不是亮度。使用 JPL MAR099 火卫一星历、火星日心位置与 IAU 极轴，按火星扁球轮廓投影。观察点按火卫一平均球面，未计地形起伏、折射、光行时和像差。降低了大气辉光曝光，暖色微尘与蓝色高层雾做了分色增强。不是实拍或秒级预报。</p>
          <p class="surface-links"><a href="https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/" target="_blank" rel="noreferrer">JPL 卫星星历 ↗</a><a href="https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc" target="_blank" rel="noreferrer">NAIF 火星形状 ↗</a></p>
        </div>`);
      $('.surface-footer').insertAdjacentHTML('beforeend', `
        <section class="pe-console" aria-label="火卫一双站日食">
          <div class="pe-line">
            <span>2026.09.27 <span class="pe-date">UTC</span></span>
            <span>切换落点 · 太阳露出面积</span>
            <span class="pe-zoom"></span>
          </div>
          <div class="pe-sites" role="group" aria-label="同一时刻换站">
            ${stations.map((site,i) => `<button type="button" data-pe-site="${site.siteId}" aria-pressed="${!i}">
              <i class="pe-sun" aria-hidden="true"></i>
              <span class="pe-number">${i+1} 号站</span>
              <span class="pe-coordinates"><b>${site.longitude}°E</b><span class="pe-name">${site.title.split(' · ')[1]}</span></span>
              <strong></strong>
            </button>`).join('')}
          </div>
          <div class="pe-time">
            <button type="button" data-pe="anchor" title="回到 00:39:00" aria-label="回到 00:39:00 UTC"><time></time><span>UTC ↺</span><svg class="pe-return" aria-hidden="true" viewBox="0 0 24 24"><path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/></svg></button>
            <div class="pe-track">
              ${contacts.map(([lo,hi]) => `<i aria-hidden="true" style="left:${(lo-start)/(end-start)*100}%;width:${(hi-lo)/(end-start)*100}%"></i>`).join('')}
              <input aria-label="双站日食时间" type="range" min="-45" max="45" step="1" value="0">
            </div>
            <div class="pe-steps">
              <button type="button" data-pe="back" aria-label="后退一秒">−1s</button>
              <button type="button" data-pe="play" aria-pressed="false">播放 1×</button>
              <button type="button" data-pe="next" aria-label="前进一秒">+1s</button>
            </div>
          </div>
        </section>`);
      const time = $('.pe-time time'), range = $('.pe-track input'), zoom = $('.pe-zoom');
      const buttons = [...root.querySelectorAll('[data-pe-site]')];
      const back = $('[data-pe="back"]'), next = $('[data-pe="next"]'), play = $('[data-pe="play"]');
      let current = 0, busy = false;
      const focus = f => {
        const angles = eclipseBearing(f);
        // Camera only. Leave more space below the limb on short screens.
        const short = innerHeight <= 500;
        look(angles.azimuth, angles.altitude - (short ? 0.24 : 0.14), short ? 35 : 40);
      };
      const pause = () => { clock.playing = false; clock.suspend(); };
      const seek = t => {
        if (busy) return;
        pause();
        clock.setTime(Math.min(end, Math.max(start, t)));
        redraw();
      };
      const pair = mountPair(root,contacts,clock,seek,redraw,listen);
      const tools = $('.lab-more-toggle');
      listen(tools, 'click', () => {
        const open = root.toggleAttribute('data-tools');
        tools.setAttribute('aria-expanded', String(open));
        tools.textContent = open ? '看两边' : '到站看';
        redraw();
      });
      const currentFrame = () => surfaceFrame(stations[current], new Date(clock.time), provider);
      listen($('[data-pe="focus"]'), 'click', () => focus(currentFrame()));
      listen($('[data-pe="sky"]'), 'click', () => {
        const angles = horizonAngles(currentFrame().targets.Mars.direction);
        look(angles.azimuth, angles.altitude - 6, 1);
      });
      listen($('[data-pe="anchor"]'), 'click', () => seek(ECLIPSE_EPOCH));
      listen(range, 'input', () => seek(ECLIPSE_EPOCH + 1000 * range.valueAsNumber));
      listen(back, 'click', () => seek(Math.floor(clock.time / 1000) * 1000 - 1000));
      listen(next, 'click', () => seek(Math.floor(clock.time / 1000) * 1000 + 1000));
      listen(play, 'click', () => {
        if (clock.playing) pause();
        else {
          if (clock.time >= end) clock.setTime(contacts[current][0] - 2000);
          clock.playing = true;
          clock.suspend();
        }
        redraw();
      });
      buttons.forEach((button, index) => listen(button, 'click', async () => {
        if (busy) return;
        if (index === current) { focus(currentFrame()); return; }
        pause();
        busy = true;
        for (const control of $('.pe-console').querySelectorAll('button,input')) control.disabled = true;
        try {
          const landed = await switchStation(stations[index].siteId);
          if (!landed) return;
          current = index;
          focus(landed);
        } catch {
          if (root.isConnected) notice('另一个落点的全景加载失败，当前视野已保留。');
        } finally {
          busy = false;
          for (const control of $('.pe-console').querySelectorAll('button,input')) control.disabled = false;
          button.focus({ preventScroll: true });
          redraw();
        }
      }));
      focus(frame);
      const phase = $('.pe-phase');
      let views;
      draw = ({ frame, camera }) => {
        zoom.textContent = `${+camera.zoom.toFixed(1)}× · ${camera.getEffectiveFOV().toFixed(1)}°`;
        if (busy) return;
        const epoch = frame.date.getTime();
        const sameFrame = state?.time === epoch && state.current === current;
        if (!sameFrame) views = stations.map((site, i) =>
          i === current ? frame : surfaceFrame(site,frame.date,provider));
        const fractions = sameFrame ? state.fractions : views.map(exposedSun);
        pair(views,fractions,epoch);
        root.dataset.labPlayState=stations[current].siteId+':'+epoch;
        // The async surface loader focuses its exit control when it lands.
        // Match the other labs on keyboard launch, only on the first frame.
        if (!state && $('.surface-exit').matches(':focus-visible')) {
          $('.pe-jumps .lab-play-target').focus({ preventScroll: true });
        }
        if (current !== state?.current) {
          buttons.forEach((button, i) => button.classList.toggle('lab-play-target', current !== i));
        }
        state = { contacts, fractions, time: epoch, current };
        buttons.forEach((button, i) => {
          const label = exposedLabel(fractions[i]);
          button.setAttribute('aria-pressed', String(current === i));
          const value = button.querySelector('strong');
          if (value.textContent !== label) {
            value.textContent = label;
            button.querySelector('.pe-sun').style.setProperty('--covered', coveredHeight(fractions[i]));
          }
        });
        const other = 1 - current;
        const exposed = fractions[current], peer = fractions[other];
        const remain = Math.max(1, Math.round((contacts[current][0] - epoch) / 1000));
        const status = exposed === 0 ? `再过约 ${remain} 秒见光`
          : exposed === 1 ? '太阳已完全露出' : peer === 0 ? `${stations[other].longitude}°E 仍在全食`
          : peer === 1 ? `${stations[other].longitude}°E 已出影` : '两地都能看见部分太阳';
        const line = `火星${current ? '下' : '上'}缘 · ${status}`;
        if (phase.textContent !== line) phase.textContent = line;
        if (time.textContent !== timeString(epoch)) time.textContent = timeString(epoch);
        range.value = String(Math.floor((epoch - ECLIPSE_EPOCH) / 1000));
        range.setAttribute('aria-valuetext', time.textContent + ' UTC');
        back.disabled = epoch <= start;
        next.disabled = epoch >= end;
        play.textContent = clock.playing ? '暂停' : epoch >= end ? '重看 1×' : '播放 1×';
        play.setAttribute('aria-pressed', String(clock.playing));
      };
    },
  };
}

export function openPhobosEclipse({ signal, onClose }) {
  signal?.throwIfAborted();
  const view = createSurfaceView(ECLIPSE_SITES[0], {
    initialDate: ECLIPSE_EPOCH, initialRate: 1, initialPlaying: false,
    phobosEclipse: eclipseObservation(), showSolarActivity: false,
    renderOrbit() {}, onClosed: () => onClose(),
  });
  const dispose = () => {
    signal?.removeEventListener('abort', dispose);
    view.dispose();
  };
  signal?.addEventListener('abort', dispose, { once: true });
  return { dispose, snapshot: view.snapshot };
}

export { observation } from '../observing/phobos.js';
