import * as THREE from 'three';
import { resolveLandingSite, surfaceFrame, angularDiameter, horizonAngles, lookDirection, nextDaylightAsync } from './geometry.js';
import { SONGBIRD_COPY, isSongbird2077Active } from '../easter-eggs/songbird-2077.js';
import { createSongbirdRadio } from '../easter-eggs/songbird-audio.js';
import { createIcons, ArrowLeft, Info, X, RotateCcw, Camera, Sunrise, ArrowUpRight } from 'lucide';
import { SurfaceClock } from './SurfaceClock.js';
import { simulationRates, formatSimulationRate, simulationRateEquivalent, simulationDirectionLabel } from '../simulation-time.js';
import { SurfaceJourney } from './SurfaceJourney.js';
import { createSurfaceSky, surfaceCameraRange } from './SurfaceSky.js';
import { earthAtmosphereGLSL } from './earth-atmosphere.js';
import { marsAtmosphereGLSL } from './mars-atmosphere.js';
import { titanAtmosphereGLSL } from './titan-atmosphere.js';
import { venusAtmosphereGLSL } from './venus-atmosphere.js';
import { cryoAtmosphereGLSL } from './cryo-atmosphere.js';
import { createEarthSurfaceAurora } from './earth-surface-aurora.js';
import './surface.css';
import { SURFACE_FOV_DEGREES, MIN_MAGNIFICATION, MAX_MAGNIFICATION } from './lens.js';
import { physicalState } from '../physics/state.js';
import { bodyTexturePath } from '../body-textures.js';
import { bodies } from '../data.js';
import { optimizedPanoramas } from '../texture-variants.js';
import panoramaPreviews from './panorama-previews.json';
import { createSolarProminences } from '../solar-prominences.js';
import { MissingEphemerisError } from '../physics/ephemeris.js';
import { ObservationGate } from '../physics/observation-gate.js';
import { heroEmblemMarkup, surfaceFactForSite } from '../../../platform/loader.ts';
import { copyObservationLink, observationURL } from '../../../platform/share-state.ts';
import { OCCATOR, createVolatileScatter, occatorHazeStrength } from '../volatile-activity.js';
import { physicalData } from '../physical-scale.js';
import { computeSurfaceGravity, formatSurfaceSkyState } from './surface-telemetry.js';

const rad = THREE.MathUtils.degToRad;
const deg = THREE.MathUtils.radToDeg;
const compass = angle => ['北','东北','东','东南','南','西南','西','西北'][Math.round(angle / 45) % 8];
const bodyNames = new Map(bodies.map(body => [body.id, body.name]));

// Camera position is fixed. A brief lens/attitude change settles the arrival;
// after landing, only the look direction changes. Time and rate carry across views.
export function createSurfaceView(siteId, {renderOrbit,onClosed,initialDate,initialRate,initialDirection=1,initialPlaying=true,initialLook,shareWarning,onDirectionChange,onPlayingChange,onRateChange,onTimeChange,provider=physicalState,showSolarActivity=true,initialActivityRate=1,phobosEclipse}) {
  let site = resolveLandingSite(siteId);
  if (!site) throw new Error('这个天体还没有开放着陆点。');
  const isOccator = site.siteId === 'ceres';
  let hazeEnabled = showSolarActivity;
  let hazeRate = initialActivityRate;
  let hazeTime = 0;
  let hazeStrength = 0;
  const parsedDate = initialDate instanceof Date ? initialDate.getTime()
    : (typeof initialDate === 'number' ? initialDate : Date.parse(initialDate || site.date));
  const startTime = Number.isFinite(parsedDate) ? parsedDate : Date.parse(site.date);
  let frame = null;
  const clock = new SurfaceClock(startTime,initialRate,onTimeChange,phobosEclipse?.interval);
  clock.playing=initialPlaying;
  clock.setDirection(initialDirection);
  const journey = new SurfaceJourney(matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (initialLook || phobosEclipse) journey.skip();
  const root = document.createElement('dialog');
  root.className = 'surface-view';
  root.dataset.phase = journey.phase;
  root.setAttribute('aria-label', `${site.name}表面观景`);
  root.innerHTML = `
    <div class="surface-canvas"></div>
    <div class="surface-vignette" aria-hidden="true"></div>
    <header class="surface-header">
      <button class="surface-exit" type="button"><i data-lucide="arrow-left"></i><span>返回轨道</span></button>
      <span class="surface-mode"><b></b> SURFACE EXPLORER</span>
      <button class="surface-info-button" type="button" aria-label="观景资料" title="观景资料" aria-expanded="false" aria-controls="surface-details"><i data-lucide="info"></i><span>观景资料</span></button>
    </header>
    <div class="surface-location"><span class="surface-eyebrow">${site.english}</span>
      <h1>${site.name}<span>·</span><small>${site.title}</small></h1>
      <p>${site.provenance}</p></div>
    <div class="surface-target" hidden><span></span><small></small></div>
    <div class="surface-target surface-target-easter" hidden><span></span><small></small></div>
    <div class="surface-crosshair" aria-hidden="true"></div>
    <section class="surface-details${isOccator ? ' has-occator' : ''}" id="surface-details" aria-label="观景说明" hidden>
      <div class="surface-details-header">
        <button class="surface-details-close" type="button" aria-label="关闭观景说明"><i data-lucide="x"></i></button>
        <span class="surface-eyebrow">这个视野从哪里来</span><h2>${site.title}</h2>
      </div>
      ${site.siteId==='moon-tycho'?`<div class="surface-easter-card"><img src="${SONGBIRD_COPY.tycho2077.badge}" alt="${SONGBIRD_COPY.tycho2077.badgeAlt}" width="50" height="50" /><div><span class="surface-easter-eyebrow">${SONGBIRD_COPY.tycho2077.eyebrow}</span><p class="surface-easter-quote">${SONGBIRD_COPY.tycho2077.message}</p><button type="button" class="surface-easter-radio" aria-pressed="false">${SONGBIRD_COPY.tycho2077.radioLabelPlay}</button><small class="surface-easter-dormant" hidden>${SONGBIRD_COPY.surfaceDormantNotice}</small></div></div>`:''}
      ${isOccator ? `<section class="surface-occator" aria-labelledby="surface-occator-title">
        <h3 id="surface-occator-title">局部日照雾霭</h3>
        <div class="surface-occator-controls">
          <button type="button" class="surface-occator-toggle" aria-pressed="${hazeEnabled}">雾霭示意 · ${hazeEnabled ? '开' : '关'}</button>
          <label class="surface-occator-rate-label">活动倍速
            <select class="surface-occator-rate">${[0.5, 1, 2, 4].map(rate => `<option value="${rate}" ${rate === hazeRate ? 'selected' : ''}>${rate}×</option>`).join('')}</select>
          </label>
        </div>
        <small class="surface-occator-state"></small>
        <p>${OCCATOR.text}</p>
      </section>` : ''}
      <p class="surface-description">${site.description}</p>
      <dl><div><dt>表面模拟时间</dt><dd class="surface-details-time"></dd></div>
      <div><dt>落点坐标</dt><dd class="surface-coordinates">${Math.abs(site.latitude).toFixed(4)}° ${site.latitude<0?'S':'N'} / ${site.longitude.toFixed(4)}° E</dd></div>
      <div><dt>${site.parentName}视直径 / 高度角</dt><dd class="surface-parent-data"></dd></div>
      <div><dt>太阳高度角</dt><dd class="surface-sun-data"></dd></div>
      <div><dt>此刻日照与相位</dt><dd class="surface-sky-state"></dd></div>
      <div><dt>表面重力 / 1 m 跌落</dt><dd class="surface-gravity-data"></dd></div></dl>
      <p class="surface-site-notes">${site.notes}</p><p>${site.coordinateNote||''} 天空随模拟日期与对应天体模型更新。地表随日照和遮挡整体调光，原图中的局部阴影保持原样；曝光与大气散射是展示近似。</p>
      ${showSolarActivity ? '<p>太阳边缘的日珥为程序示意。</p>' : ''}
      <p class="surface-accuracy"></p><p class="surface-credit">${site.credit}</p>
      <p class="surface-links"><a href="${site.source}" target="_blank" rel="noreferrer">地表资料 ↗</a><a href="/surface/README.md" target="_blank" rel="noreferrer">加工与来源 ↗</a></p>
    </section>
    <section class="surface-clock-panel" aria-label="表面时间设置" id="surface-clock-panel" hidden>
      <div class="surface-clock-heading"><span>地表时间</span><button type="button" class="surface-clock-close" aria-label="关闭时间设置">×</button></div>
      <div class="surface-rate-heading"><label for="surface-rate">地表流速 · 与轨道同步</label><output class="surface-rate-value" for="surface-rate">${formatSimulationRate(clock.rate)}</output></div>
      <input id="surface-rate" class="surface-rate" type="range" min="0" max="${simulationRates.length-1}" step="1" value="${simulationRates.indexOf(clock.rate)}">
      <div class="surface-rate-limits" aria-hidden="true"><span>${formatSimulationRate(simulationRates[0])}</span><span>${formatSimulationRate(simulationRates.at(-1))}</span></div>
      <p class="surface-rate-equivalent"></p>
      <div class="surface-clock-actions"><button type="button" class="surface-direction" aria-pressed="false">时间方向 · 正放</button><button type="button" class="surface-rewind">回到着陆时刻</button></div>
    </section>
    <footer class="surface-footer"><div class="surface-bearing"><span>朝向</span><strong></strong><small>眼高 1.65 m</small><small class="surface-optics">1× · 纵向视场 62.0°</small></div>
      <div class="surface-actions" role="toolbar" aria-label="地表观测"><button type="button" class="surface-aim" aria-expanded="false" aria-controls="surface-aim-list"><span>望向</span><i data-lucide="arrow-up-right"></i></button>
        <button type="button" class="surface-daylight" aria-label="前往下一次日照" title="前往下一次日照"><i data-lucide="sunrise"></i><span>寻找日照</span></button>
        <button type="button" class="surface-reset" aria-label="恢复着陆视角" title="恢复着陆视角"><i data-lucide="rotate-ccw"></i><span>重置朝向</span></button>
        <button type="button" class="surface-photo" aria-label="留张照片" title="留张照片"><i data-lucide="camera"></i><span>留张照片</span></button>
        <button type="button" class="surface-share">复制观测链接</button>
        <button type="button" class="surface-pause" aria-pressed="false">暂停时间</button></div>
      <div class="surface-time-row"><button type="button" class="surface-time-toggle" aria-expanded="false" aria-controls="surface-clock-panel">地表流速 · ${formatSimulationRate(clock.rate)}</button><time class="surface-time-readout"></time></div>
      </footer>
    <div class="surface-aim-list" id="surface-aim-list" role="group" aria-label="观测目标" hidden></div>
    <div class="surface-message" role="status" hidden></div>
    <div class="surface-ephemeris" hidden><span role="status"></span><button type="button" class="surface-ephemeris-retry" hidden>重试星历</button></div>
    <div class="surface-transition-cover" aria-hidden="true"></div>
    <div class="surface-journey-caption" role="status">
      <div class="surface-journey-emblem">${heroEmblemMarkup('surface')}</div>
      <span class="surface-eyebrow">DESTINATION / ${site.english}</span>
      <strong>准备前往${site.name}</strong>
      <p>准备地表全景与天空</p>
      <div class="surface-journey-track"><b></b></div>
      <p class="surface-journey-fact">${surfaceFactForSite(site.name)}</p>
    </div>
    <button type="button" class="surface-skip">跳过动画</button>`;
  document.body.append(root);
  createIcons({root,icons:{ArrowLeft,Info,X,RotateCcw,Camera,Sunrise,ArrowUpRight}});
  root.showModal();
  const $ = selector => root.querySelector(selector);
  const events = new AbortController();
  const textures = new Set();
  let renderer, sky, domeMaterial = null, disposed = false, loaded = false, raf = 0, noticeTimer = 0, groundMask;
  let constellationOverlay = null, constellationsOn = false, constellationLoading = false, deepSkyPortals = null;
  let finishSurfaceLoading;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const syncSurfaceEasterState = () => {
    const active = isSongbird2077Active(clock.time);
    if (domeMaterial?.uniforms?.tychoBeacon) {
      domeMaterial.uniforms.tychoBeacon.value = site.siteId === 'moon-tycho' && active ? 1 : 0;
    }
    if (site.siteId !== 'moon-tycho') return;
    if (!active && surfaceRadio?.isPlaying()) surfaceRadio.stop();
    const btn = $('.surface-easter-radio');
    const dormant = $('.surface-easter-dormant');
    if (btn) {
      btn.disabled = !active;
      const playing = Boolean(active && surfaceRadio?.isPlaying());
      btn.setAttribute('aria-pressed', String(playing));
      btn.textContent = !active
        ? '第谷电波休眠（需 2077 年起）'
        : playing ? SONGBIRD_COPY.tycho2077.radioLabelStop : SONGBIRD_COPY.tycho2077.radioLabelPlay;
    }
    if (dormant) dormant.hidden = active;
  };
  const surfaceRadio = site.siteId === 'moon-tycho' ? createSongbirdRadio({
    onChange: () => syncSurfaceEasterState(),
  }) : null;
  if ($('.surface-easter-radio')) {
    $('.surface-easter-radio').addEventListener('click', () => {
      if (!isSongbird2077Active(clock.time)) return;
      surfaceRadio?.toggle();
      syncSurfaceEasterState();
    }, { signal: events.signal });
  }
  let lastFrame = null, skyTime = null, lastOrbit = null, resetExposure = true;
  let lastReadout = '', lastControls = '';
  const initialPitch = () => {
    if (site.siteId === 'moon-tycho') {
      if (innerHeight < 540) return site.initialPitch + 2;
      if (innerWidth < 600) return site.initialPitch - 1.5;
    }
    return site.initialPitch + (site.id === 'europa' && innerWidth < 600 ? 8 : 0);
  };
  let resetPitch = initialPitch();
  let heading = initialLook?.heading ?? site.initialHeading, pitch = initialLook?.pitch ?? resetPitch, motion = null;
  const viewPointers = new Map();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#020305');
  const camera = new THREE.PerspectiveCamera(SURFACE_FOV_DEGREES,innerWidth/innerHeight,surfaceCameraRange.near,surfaceCameraRange.far);
  const haze = isOccator ? createVolatileScatter('mist') : null;
  const earthAurora = site.activity === 'earth-aurora' ? createEarthSurfaceAurora({ scene, reducedMotion: journey.reducedMotion }) : null;
  let auroraPhase = 0;
  if (haze) {
    // Align with the visible bright salt crust in the authored panorama.
    // These are staging units for the fixed viewpoint, not a field survey.
    haze.mesh.position.set(-2.3, 2.32, 20);
    haze.mesh.scale.set(6.4, 0.58, 5.4);
    haze.mesh.renderOrder = 21;
    scene.add(haze.mesh);
  }
  camera.position.set(0,0,0);
  let magnification=MIN_MAGNIFICATION;
  const resizeObserver=new ResizeObserver(()=>{
    root.style.setProperty('--surface-footer-height',`${$('.surface-footer').getBoundingClientRect().height}px`);
    root.style.setProperty('--surface-header-bottom',`${$('.surface-header').getBoundingClientRect().bottom}px`);
  });
  resizeObserver.observe($('.surface-footer'));resizeObserver.observe($('.surface-header'));

  const listen = (target, name, callback, options = {}) => target.addEventListener(name,callback,{...options,signal:events.signal});
  if (haze) {
    const button = $('.surface-occator-toggle');
    listen(button, 'click', () => {
      hazeEnabled = !hazeEnabled;
      button.textContent = `雾霭示意 · ${hazeEnabled ? '开' : '关'}`;
      button.setAttribute('aria-pressed', String(hazeEnabled));
      invalidate();
    });
    listen($('.surface-occator-rate'), 'change', event => {
      hazeRate = Number(event.target.value);
      invalidate();
    });
  }
  const gate=new ObservationGate(provider,[site.id,site.parent.toLowerCase()],()=>{
    if(disposed)return;
    const status=$('.surface-ephemeris'), retry=$('.surface-ephemeris-retry');
    status.hidden=!gate.blocked;
    status.querySelector('span').textContent=gate.error
      ? `${gate.error.message}。观景时间已暂停，可重试或返回轨道。`
      : '正在加载当前观景所需星历，观景时间暂缓。';
    retry.hidden=!gate.error;retry.disabled=Boolean(gate.pending);
    root.dataset.ephemeris=gate.error?'error':gate.pending?'loading':'ready';
    if(!gate.blocked&&document.activeElement===retry)$('.surface-exit').focus();
    clock.suspend();lastFrame=null;invalidate();
  });
  clock.canAdvance=time=>gate.check(new Date(time));
  listen($('.surface-ephemeris-retry'),'click',async()=>{
    try {
      await gate.retry();
      if(disposed)return;
      if(!loaded){journey.enter('preparing');void load();}
      else invalidateSky();
    } catch { /* The persistent notice keeps the retry reachable. */ }
  });
  function setClockPanel(open, focus=true) {
    $('.surface-clock-panel').hidden=!open;
    $('.surface-time-toggle').setAttribute('aria-expanded',String(open));
    if(open){info(false,false);setAimPanel(false,false);}
    if(focus)(open?$('.surface-clock-close'):$('.surface-time-toggle')).focus();
  }
  function notice(text) {
    $('.surface-message').textContent = text;
    $('.surface-message').hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(()=>{$('.surface-message').hidden=true;},4000);
  }
  function info(open, focus = true) {
    $('.surface-details').hidden = !open;
    $('.surface-info-button').setAttribute('aria-expanded',String(open));
    if(open){setClockPanel(false,false);setAimPanel(false,false);updateReadout();}
    if(focus)(open?$('.surface-details-close'):$('.surface-info-button')).focus();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    constellationOverlay?.dispose();
    earthAurora?.dispose();
    surfaceRadio?.dispose();
    events.abort(); gate.dispose(); resizeObserver.disconnect(); clearTimeout(noticeTimer); cancelAnimationFrame(raf);
    scene.traverse(object => {
      object.geometry?.dispose();
      for (const material of [object.material].flat().filter(Boolean)) {
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
        for (const uniform of Object.values(material.uniforms || {})) if (uniform?.value?.isTexture) textures.add(uniform.value);
        material.dispose();
      }
    });
    for (const texture of textures) texture.dispose();
    renderer?.dispose(); renderer?.forceContextLoss();
    root.close(); root.remove();
  }
  function exit() {
    if(disposed)return;
    motion=null;viewPointers.clear();setClockPanel(false);info(false,false);setAimPanel(false,false);
    journey.exit();if(phobosEclipse)journey.skip();lastFrame=null;invalidate();
  }
  listen($('.surface-exit'),'click',exit);
  function dismiss() {
    if (constellationOverlay?.cardOpen) constellationOverlay.closeCard(true);
    else if (!$('.surface-aim-list').hidden) setAimPanel(false);
    else if (!$('.surface-details').hidden) info(false);
    else if(!$('.surface-clock-panel').hidden)setClockPanel(false);
    else exit();
  }
  listen(root,'cancel',event=>{event.preventDefault();dismiss();});
  // Some native close requests cannot be canceled. Restore the orbit UI even
  // if the browser closes the dialog before the animated exit can finish.
  listen(root,'close',()=>{if(!disposed){const finalTime=clock.time;dispose();onClosed(finalTime);}});
  listen($('.surface-info-button'),'click',()=>info($('.surface-details').hidden));
  listen($('.surface-details-close'),'click',()=>info(false));
  listen($('.surface-skip'),'click',()=>{journey.skip();invalidate();});
  listen($('.surface-time-toggle'),'click',()=>setClockPanel($('.surface-clock-panel').hidden));
  listen($('.surface-clock-close'),'click',()=>setClockPanel(false));
  const displayMagnification = () => Number(magnification.toFixed(2));
  function setMagnification(value) {
    const next = THREE.MathUtils.clamp(value, MIN_MAGNIFICATION, phobosEclipse?.maxZoom ?? MAX_MAGNIFICATION);
    if (next === magnification) return;
    magnification=next;
    camera.zoom=magnification;camera.updateProjectionMatrix();
    $('.surface-optics').textContent=`${displayMagnification()}× · 纵向视场 ${camera.getEffectiveFOV().toFixed(1)}°`;
    root.dataset.magnification=String(magnification);invalidateSky();
  }
  listen($('.surface-share'), 'click', async () => {
    const link = observationURL(location.origin, { kind: 'surface', site: site.siteId, date: clock.time,
      playing: clock.playing, speed: clock.rate, direction: clock.direction, dynamics: isOccator ? hazeEnabled : showSolarActivity,
      heading, pitch, zoom: magnification });
    if (await copyObservationLink(link) && !disposed) notice('已复制观测链接 · 落点、朝向、倍率与时间');
  });
  listen($('.surface-rate'),'input',event=>{
    clock.tick(performance.now(),journey.phase==='landed'&&!document.hidden);
    clock.setRate(simulationRates[Number(event.target.value)]);
    onRateChange?.(clock.rate);
    invalidate();
  });
  listen($('.surface-pause'),'click',()=>{
    clock.tick(performance.now(),journey.phase==='landed'&&!document.hidden);
    clock.playing=!clock.playing;clock.suspend();lastFrame=null;invalidate();
    onPlayingChange?.(clock.playing);
  });
  listen($('.surface-direction'),'click',()=>{
    clock.tick(performance.now(),journey.phase==='landed'&&!document.hidden&&!gate.blocked);
    clock.setDirection(-clock.direction);onDirectionChange?.(clock.direction);
    // A failed year ahead must not trap a user who reverses into available data.
    gate.check(new Date(clock.time));lastFrame=null;invalidate();
  });
  listen($('.surface-rewind'),'click',()=>{clock.reset();resetExposure=true;invalidateSky();});
  listen(document,'visibilitychange',()=>{
    clock.suspend();lastFrame=null;
    if(document.hidden){cancelAnimationFrame(raf);raf=0;}else invalidate();
  });

  function updateReadout() {
    const iso=new Date(clock.time).toISOString();
    const time=iso.replace('T',' ').slice(0,19)+' UTC';
    if(time!==lastReadout){
      lastReadout=time;$('.surface-time-readout').textContent=time;
      $('.surface-time-readout').dateTime=iso;
      $('.surface-details-time').textContent=time;
    }
    const parent=frame?.targets[site.parent];
    if(parent && !$('.surface-details').hidden){
      $('.surface-accuracy').textContent=frame.accuracy;
      $('.surface-parent-data').textContent=`${deg(angularDiameter(site.parentRadiusKm,parent.distanceKm)).toFixed(2)}° / ${horizonAngles(parent.direction).altitude.toFixed(1)}°`;
      const sunAlt = horizonAngles(frame.targets.Sun.direction).altitude;
      $('.surface-sun-data').textContent=`${sunAlt.toFixed(1)}°`;
      const sunDiam = deg(angularDiameter(physicalData.sun.radiusKm, frame.targets.Sun.distanceKm));
      const parentPhase = site.parent !== 'Sun' && frame.physical?.bodies?.get(site.parent.toLowerCase()) && frame.physical?.bodies?.get('sun')
        ? (() => {
            const pPos = frame.physical.bodies.get(site.parent.toLowerCase()).positionKm;
            const sPos = frame.physical.bodies.get('sun').positionKm;
            const bPos = frame.physical.bodies.get(site.id)?.positionKm;
            if (!bPos) return null;
            const toSun = sPos.clone().sub(pPos).normalize();
            const toObs = bPos.clone().sub(pPos).normalize();
            return 0.5 * (1 + toSun.dot(toObs));
          })()
        : null;
      const skyStateEl = $('.surface-sky-state');
      if (skyStateEl) {
        skyStateEl.textContent = formatSurfaceSkyState({
          sunAltitudeDeg: sunAlt,
          sunDiameterDeg: sunDiam,
          sunVisibleFraction: frame.sunVisibleFraction ?? 1,
          parentName: site.parentName,
          parentPhaseFraction: parentPhase,
          isOpaqueAtmosphere: Boolean(sky?.isOpaqueSky?.()),
        });
      }
      const gravEl = $('.surface-gravity-data');
      if (gravEl && !gravEl.textContent) {
        const g = computeSurfaceGravity(site.id);
        gravEl.textContent = g ? `${g.summary}${g.irregular ? '（不规则小天体均值）' : ''}` : '—';
      }
    }
    const controls=`${clock.playing}/${clock.direction}/${clock.rate}/${gate.blocked}`;
    if(controls===lastControls)return;
    lastControls=controls;
    const direction=simulationDirectionLabel(clock.direction);
    $('.surface-time-toggle').textContent=gate.blocked?'星历未就绪 · 时间暂缓':`${clock.playing?'时间设置':'已暂停'} · ${direction} ${formatSimulationRate(clock.rate)}`;
    $('.surface-direction').textContent=`时间方向 · ${direction}`;
    $('.surface-direction').setAttribute('aria-pressed',String(clock.direction===-1));
    const equivalent = simulationRateEquivalent(clock.rate);
    $('.surface-rate-value').textContent=formatSimulationRate(clock.rate);
    $('.surface-rate-equivalent').textContent=equivalent;
    $('.surface-rate').setAttribute('aria-valuetext',`${clock.rate} 倍真实时间，${equivalent}`);
    $('.surface-pause').textContent=clock.playing?'暂停时间':'继续时间';
    $('.surface-pause').setAttribute('aria-pressed',String(!clock.playing));
  }

  function updateCamera(settle = 1) {
    heading = THREE.MathUtils.euclideanModulo(heading,360);
    pitch = THREE.MathUtils.clamp(pitch,-85,89);
    const lens=SURFACE_FOV_DEGREES+(1-settle)*8;
    if(camera.fov!==lens){camera.fov=lens;camera.updateProjectionMatrix();}
    camera.lookAt(lookDirection(heading,pitch-(1-settle)*10));
    if(settle<1)camera.rotateZ(rad((1-settle)*.8));
    camera.updateMatrixWorld();
  }
  function updateLabels() {
    $('.surface-bearing strong').textContent = `${compass(heading)} ${heading.toFixed(0)}° · 仰角 ${pitch >= 0 ? '+' : ''}${pitch.toFixed(0)}°`;
    root.dataset.heading = heading.toFixed(2); root.dataset.pitch = pitch.toFixed(2);
    const parent=frame.targets[site.parent];
    const point = parent.direction.clone().multiplyScalar(500).project(camera);
    const angles=horizonAngles(parent.direction);
    const inView = !site.obscuredParent&&angles.altitude>0&&parent.direction.dot(lookDirection(heading,pitch)) > 0 && Math.abs(point.x)<.85 && Math.abs(point.y)<.72;
    const label = $('.surface-target');
    const u=THREE.MathUtils.euclideanModulo((angles.azimuth-site.panoramaCenter)/360+.5,1);
    const v=THREE.MathUtils.clamp(.5-angles.altitude/180,0,.999);
    const occluded=groundMask&&groundMask[(Math.floor(v*256)*512+Math.floor(u*512))*4+3]>128;
    label.hidden = !inView||occluded;
    if (inView) {
      label.style.left = `${(point.x*.5+.5)*innerWidth}px`;
      const disc = Math.tan(angularDiameter(site.parentRadiusKm,parent.distanceKm)/2) / Math.tan(rad(camera.fov/2)) * camera.zoom * innerHeight*.5;
      label.style.top = `${(-point.y*.5+.5)*innerHeight+disc+17}px`;
      label.querySelector('span').textContent = site.parentName;
      label.querySelector('small').textContent = `${(parent.distanceKm/10000).toFixed(1)} 万公里`;
      const bounds=label.getBoundingClientRect();
      if(bounds.bottom>$('.surface-footer').getBoundingClientRect().top-12||bounds.top<78)label.hidden=true;
      const location=$('.surface-location').getBoundingClientRect();
      if(bounds.left<location.right&&bounds.right>location.left&&bounds.top<location.bottom&&bounds.bottom>location.top)label.hidden=true;
    }
    updateEasterHud();
  }
  function updateEasterHud() {
    const easterLabel = $('.surface-target-easter');
    if (!easterLabel) return;
    easterLabel.hidden = true;
    const targets = sky?.getEasterEggTargets?.();
    if (!targets?.active) return;
    const look = lookDirection(heading, pitch);
    const parentLabel = $('.surface-target');
    const parentRect = parentLabel && !parentLabel.hidden ? parentLabel.getBoundingClientRect() : null;
    let parentDiscRect = null;
    const parentTarget = frame?.targets?.[site.parent];
    if (parentTarget && !site.obscuredParent && parentTarget.direction.dot(look) > 0) {
      const pp = parentTarget.direction.clone().multiplyScalar(500).project(camera);
      const pr = Math.tan(angularDiameter(site.parentRadiusKm, parentTarget.distanceKm) / 2) / Math.tan(rad(camera.fov / 2)) * camera.zoom * innerHeight * 0.5 + 8;
      const px = (pp.x * 0.5 + 0.5) * innerWidth;
      const py = (-pp.y * 0.5 + 0.5) * innerHeight;
      parentDiscRect = { left: px - pr, right: px + pr, top: py - pr, bottom: py + pr };
    }
    const footerTop = $('.surface-footer').getBoundingClientRect().top - 12;
    const headerBottom = Math.max(78, $('.surface-header').getBoundingClientRect().bottom + 8);
    const location = $('.surface-location').getBoundingClientRect();

    const place = (direction, title, sub, minZoom, maxAngleDeg) => {
      const angles = horizonAngles(direction);
      if (angles.altitude <= 0) return false;
      const cosAngle = direction.dot(look);
      if (cosAngle <= 0) return false;
      const angleDeg = deg(Math.acos(THREE.MathUtils.clamp(cosAngle, -1, 1)));
      if (magnification < minZoom && angleDeg > maxAngleDeg) return false;
      const u = THREE.MathUtils.euclideanModulo((angles.azimuth - site.panoramaCenter) / 360 + 0.5, 1);
      const v = THREE.MathUtils.clamp(0.5 - angles.altitude / 180, 0, 0.999);
      const occluded = groundMask && groundMask[(Math.floor(v * 256) * 512 + Math.floor(u * 512)) * 4 + 3] > 128;
      if (occluded) return false;
      const proj = direction.clone().multiplyScalar(500).project(camera);
      if (Math.abs(proj.x) >= 0.86 || Math.abs(proj.y) >= 0.76) return false;
      const sx = (proj.x * 0.5 + 0.5) * innerWidth;
      const sy = (-proj.y * 0.5 + 0.5) * innerHeight;
      easterLabel.querySelector('span').textContent = title;
      easterLabel.querySelector('small').textContent = sub;
      easterLabel.hidden = false;
      const overlaps = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      // Measure once, then evaluate every candidate placement purely in arithmetic (zero reflow loop).
      const { width: labelW, height: labelH } = easterLabel.getBoundingClientRect();
      const clampedX = THREE.MathUtils.clamp(sx, labelW / 2 + 12, innerWidth - labelW / 2 - 12);
      const belowParentTop = Math.max(sy + 18, (parentRect ? parentRect.bottom + 8 : 0), (parentDiscRect ? parentDiscRect.bottom + 8 : 0));
      const aboveParentTop = Math.min(sy - labelH - 16, (parentDiscRect ? parentDiscRect.top - labelH - 10 : sy - labelH - 16));
      const candidates = [
        { left: sx, top: sy + 18, align: -0.5, transform: 'translateX(-50%)' },
        { left: sx - 16, top: sy - labelH / 2, align: -1, transform: 'translateX(-100%)' },
        { left: sx + 16, top: sy - labelH / 2, align: 0, transform: 'translateX(0)' },
        { left: sx, top: sy - labelH - 16, align: -0.5, transform: 'translateX(-50%)' },
        { left: clampedX, top: belowParentTop, align: -0.5, transform: 'translateX(-50%)' },
        { left: clampedX, top: aboveParentTop, align: -0.5, transform: 'translateX(-50%)' },
      ];
      for (const pos of candidates) {
        const bx = pos.left + pos.align * labelW;
        const bounds = { left: bx, right: bx + labelW, top: pos.top, bottom: pos.top + labelH };
        if (
          bounds.left >= 10 &&
          bounds.right <= innerWidth - 10 &&
          bounds.top >= headerBottom &&
          bounds.bottom <= footerTop &&
          !overlaps(bounds, location) &&
          !overlaps(bounds, parentRect) &&
          !overlaps(bounds, parentDiscRect)
        ) {
          easterLabel.style.left = `${pos.left}px`;
          easterLabel.style.top = `${pos.top}px`;
          easterLabel.style.transform = pos.transform;
          return true;
        }
      }
      easterLabel.hidden = true;
      return false;
    };

    if (targets.crystalPalace?.visible) {
      const cp = targets.crystalPalace;
      place(
        cp.direction,
        '水晶宫 · CRYSTAL PALACE',
        `地月 L1 · 约 ${(cp.moonDistanceKm / 10000).toFixed(1)} 万公里`,
        2,
        14,
      );
    } else if (targets.tychoEcho?.visible) {
      place(
        targets.tychoEcho.direction,
        '第谷 · 2077 信号回波',
        `TYCHO 43.31°S · 望远镜 ${displayMagnification()}×`,
        4,
        12,
      );
    }
  }
  function render(now = performance.now()) {
    raf = 0;
    if (disposed || document.hidden) return;
    const dt=lastFrame===null?0:Math.min(Math.max(0,now-lastFrame),100);
    lastFrame=now;
    journey.tick(dt);
    if(journey.phase==='closed'){const finalTime=clock.time;dispose();onClosed(finalTime);return;}
    const sample=journey.sample(), interactive=journey.phase==='landed';
    if (haze && interactive && clock.playing && !gate.blocked && hazeEnabled && !reducedMotion) hazeTime += dt / 1000 * hazeRate;
    if (earthAurora && interactive && clock.playing && !gate.blocked && !journey.reducedMotion) auroraPhase += (dt / 1000) * 0.4;
    clock.tick(now,interactive&&!gate.blocked);
    if(root.dataset.phase!==journey.phase){
      root.dataset.phase=journey.phase;
      root.dataset.ready=String(interactive);
      for(const selector of ['.surface-footer','.surface-details','.surface-clock-panel'])$(selector).inert=!interactive;
      $('.surface-info-button').disabled=!interactive;
      if(interactive){motion=null;$('.surface-exit').focus();if(shareWarning)notice(shareWarning);}
    }
    $('.surface-canvas').hidden=!sample.surface;
    $('.surface-transition-cover').style.opacity=sample.cover;
    const caption={preparing:[`准备前往${site.name}`,'准备地表全景与天空'],approach:[`正在接近${site.name}`,'锁定着陆观景点'],settling:['即将抵达','正在稳定视角'],departing:['离开表面','返回轨道观测'],retreating:['正在返回轨道','恢复原来的观测视角']}[journey.phase];
    if(caption){$('.surface-journey-caption strong').textContent=caption[0];$('.surface-journey-caption p').textContent=caption[1];}
    $('.surface-journey-track b').style.transform=`scaleX(${sample.orbit})`;
    if(!sample.surface && lastOrbit!==sample.orbit){renderOrbit(sample.orbit);lastOrbit=sample.orbit;}
    if(sample.surface)lastOrbit=null;
    if (motion) {
      motion.elapsed+=dt;
      const t = Math.min(1,motion.elapsed/motion.duration), ease=t*t*(3-2*t);
      heading=motion.heading+motion.delta*ease;
      pitch=THREE.MathUtils.lerp(motion.pitch,motion.targetPitch,ease);
      if(t===1) motion=null;
    }
    if(loaded&&sample.surface){
      drawSurface(sample.settle,interactive&&clock.playing&&!gate.blocked ? dt/1000 : 0);
      if (interactive && finishSurfaceLoading) {
        const finish = finishSurfaceLoading;
        finishSurfaceLoading = null;
        finish();
      }
    }
    if(motion||['approach','settling','departing','retreating'].includes(journey.phase)||(interactive&&clock.playing&&!gate.blocked))invalidate();
  }
  function drawSurface(settle=1,elapsedSeconds=0) {
    updateCamera(settle);
    // Sample the sky and project its labels at the same instant on every
    // playback frame. Camera-only redraws can reuse the paused sky.
    if(skyTime!==clock.time){
      frame=sky.update(clock.time,camera,{resetExposure,elapsedSeconds,observer:site});
      skyTime=clock.time;
      resetExposure=false;
      syncSurfaceEasterState();
    } else sky.faceCamera(camera);
    updateOccator();
    if (earthAurora && frame) {
      const sunAlt = domeMaterial?.uniforms?.sunAlt?.value ?? horizonAngles(frame.targets.Sun.direction).altitude;
      const eclipse = domeMaterial?.uniforms?.eclipse?.value ?? 1;
      const hours = (((clock.time / 3600000) % 24) + 24) % 24 + auroraPhase;
      earthAurora.update({ hours, sunAlt, eclipse });
    }
    updateReadout();
    updateLabels();
    if (constellationOverlay && frame && sky) {
      constellationOverlay.update({
        skyRotation: frame.rotation,
        camera,
        width: innerWidth,
        height: innerHeight,
        visibility: constellationsOn && journey.phase === 'landed' && $('.surface-details').hidden ? sky.starVisibility() : 0,
        occluded(worldDir) {
          const angles = horizonAngles(worldDir);
          return angles.altitude < -0.5 || terrainOccludes(angles.azimuth, angles.altitude);
        },
        safeTop: 68,
        safeBottom: innerHeight <= 500 ? 74 : 138,
        safeSide: 18,
      });
    }
    phobosEclipse?.draw({ site, frame, camera });
    renderer.render(scene,camera);
  }
  async function toggleSurfaceConstellations() {
    if (sky?.isOpaqueSky?.()) {
      notice('当前天体大气过于浓厚，无法从地表观测星空与星座。');
      return;
    }
    constellationsOn = !constellationsOn;
    if (!constellationsOn) {
      constellationOverlay?.setEnabled(false);
      invalidate();
      return;
    }
    if (!constellationOverlay) {
      if (constellationLoading) return;
      constellationLoading = true;
      try {
        const mod = await import('../sky-constellations.js');
        if (disposed) return;
        deepSkyPortals = mod.DEEP_SKY_PORTALS;
        constellationOverlay = mod.createConstellationOverlay({
          scene,
          host: root,
          isSurface: true,
          onStateChange: invalidate,
        });
      } catch (error) {
        console.error('Surface constellations failed:', error);
        constellationsOn = false;
        notice('星座层暂时无法载入。');
        return;
      } finally {
        constellationLoading = false;
      }
    }
    constellationOverlay.setEnabled(constellationsOn);
    invalidate();
  }
  function updateOccator() {
    if (!haze || !frame) return;
    const sun = frame.targets.Sun.direction;
    hazeStrength = occatorHazeStrength(sun.y, hazeEnabled);
    haze.update({ strength: hazeStrength * 0.60, time: hazeTime, sun });
    const status = !hazeEnabled ? '雾霭示意已关闭' : hazeStrength > 0 ? '日照下显示薄霭示意' : '太阳低于地平线，薄霭已消退';
    const readout = $('.surface-occator-state');
    if (readout.textContent !== status) readout.textContent = status;
  }
  function invalidate(){if(!raf&&!disposed&&!document.hidden)raf=requestAnimationFrame(render);}
  function invalidateSky(){skyTime=null;invalidate();}
  function aim(targetHeading,targetPitch) {
    const delta=THREE.MathUtils.euclideanModulo(targetHeading-heading+180,360)-180;
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:950;
    if(!duration){ heading=targetHeading;pitch=targetPitch;motion=null; }
    else motion={heading,pitch,delta,targetPitch,elapsed:0,duration};
    lastFrame=null;invalidate();
  }
  function aimStatus(name, target, angles) {
    if (!target || !angles || gate.blocked) return '等待星历';
    const limb = site.lowSunExposure && name === 'Sun' ? deg(target.angularDiameter / 2) : 0;
    const testedAltitude = angles.altitude + limb;
    if (testedAltitude < 0) return '地平线下';
    if (site.atmosphere === 'venus' || site.atmosphere === 'titan' || (name === site.parent && site.obscuredParent)) return '雾霾遮蔽';
    const u=THREE.MathUtils.euclideanModulo((angles.azimuth-site.panoramaCenter)/360+.5,1);
    const v=THREE.MathUtils.clamp(.5-testedAltitude/180,0,.999);
    if (groundMask?.[(Math.floor(v*256)*512+Math.floor(u*512))*4+3]>128) return '地形遮挡';
    const blocker = Object.entries(frame.targets).find(([other, body]) => other !== name && sky.hasTarget(other) &&
      body.distanceKm < target.distanceKm && body.direction.angleTo(target.direction) + target.angularDiameter / 2 < body.angularDiameter / 2);
    return blocker ? `${bodyNames.get(blocker[1].id) || blocker[0]}遮挡` : '';
  }
  function setAimPanel(open, focus = true) {
    const panel = $('.surface-aim-list');
    const toggle = $('.surface-aim');
    if (open && (!frame || !sky)) return;
    if (open) {
      setClockPanel(false,false);info(false,false);
      const names = new Set([site.parent, 'Sun']);
      if (site.id === 'earth') names.add('Moon');
      for (const [name, target] of Object.entries(frame.targets).sort((a,b)=>b[1].angularDiameter-a[1].angularDiameter)) {
        if (names.size >= 7) break;
        if (sky.hasTarget(name) && target.angularDiameter >= rad(.08)) names.add(name);
      }
      const buttons = [...names].map(name => {
        const target = frame.targets[name];
        const angles = target && horizonAngles(target.direction);
        const button = document.createElement('button');
        const label = document.createElement('span');
        const status = document.createElement('small');
        button.type = 'button';
        button.dataset.target = name;
        label.textContent = name === site.parent ? site.parentName : name === 'Moon' ? '月亮' : bodyNames.get(target?.id) || name;
        status.textContent = aimStatus(name, target, angles) || `${angles.altitude.toFixed(0)}°`;
        button.append(label, status);
        return button;
      });
      if (!sky.isOpaqueSky?.()) {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.dataset.constellations = 'toggle';
        toggleBtn.setAttribute('aria-pressed', String(constellationsOn));
        toggleBtn.innerHTML = `<span>星座与深空</span><small>${constellationsOn ? '已开启' : '已关闭'}</small>`;
        buttons.push(toggleBtn);
        if (constellationsOn && deepSkyPortals) {
          for (const portal of deepSkyPortals) {
            const worldDir = new THREE.Vector3(
              Math.cos(portal.dec) * Math.cos(portal.ra),
              Math.cos(portal.dec) * Math.sin(portal.ra),
              Math.sin(portal.dec),
            ).applyMatrix3(frame.rotation).normalize();
            const angles = horizonAngles(worldDir);
            const occluded = angles.altitude < 0 || terrainOccludes(angles.azimuth, angles.altitude);
            if (occluded) continue;
            const pBtn = document.createElement('button');
            pBtn.type = 'button';
            pBtn.dataset.portalAz = String(angles.azimuth);
            pBtn.dataset.portalAlt = String(angles.altitude);
            pBtn.innerHTML = `<span>✦ ${portal.name}</span><small>${angles.altitude.toFixed(0)}°</small>`;
            buttons.push(pBtn);
          }
        }
      }
      panel.replaceChildren(...buttons);
    }
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
    if (focus) (open ? panel.querySelector('button') : toggle).focus();
  }
  listen($('.surface-aim'),'click',()=>setAimPanel($('.surface-aim-list').hidden));
  listen($('.surface-aim-list'),'click',event=>{
    const toggleBtn = event.target.closest('button[data-constellations]');
    if (toggleBtn) {
      void toggleSurfaceConstellations().then(() => {
        if (!disposed && !$('.surface-aim-list').hidden) setAimPanel(true, false);
      });
      return;
    }
    const portalBtn = event.target.closest('button[data-portal-az]');
    if (portalBtn) {
      setAimPanel(false);
      aim(Number(portalBtn.dataset.portalAz), Number(portalBtn.dataset.portalAlt));
      return;
    }
    const button = event.target.closest('button[data-target]');
    if (!button) return;
    const name = button.dataset.target;
    const target = frame.targets[name];
    const angles = target && horizonAngles(target.direction);
    const status = aimStatus(name,target,angles);
    setAimPanel(false);
    if (status) notice(`${button.firstChild.textContent} · ${status}`);
    else aim(angles.azimuth,angles.altitude);
  });
  listen($('.surface-aim-list'),'keydown',event=>{
    if (!['ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
    const entries = [...event.currentTarget.querySelectorAll('button')];
    const current = entries.indexOf(event.target);
    const next = {Home:0, End:entries.length - 1,
      ArrowUp:Math.max(0,current - 1), ArrowDown:Math.min(entries.length - 1,current + 1)}[event.key];
    event.preventDefault();
    event.stopPropagation();
    entries[next]?.focus();
  });
  listen(root,'pointerdown',event=>{
    if (!$('.surface-aim-list').hidden && !event.target.closest('.surface-aim-list,.surface-aim')) setAimPanel(false,false);
  });
  function terrainOccludes(azimuth, altitude) {
    if (!groundMask) return false;
    const u=THREE.MathUtils.euclideanModulo((azimuth-site.panoramaCenter)/360+.5,1);
    const col=Math.floor(u*512);
    // Require ~1.5° clearance above the panorama skyline so the solar disc sits visibly above ridges.
    for (const offset of [0, -1.5]) {
      const v=THREE.MathUtils.clamp(.5-(altitude+offset)/180,0,.999);
      if (groundMask[(Math.floor(v*256)*512+col)*4+3]>128) return true;
    }
    return false;
  }
  listen($('.surface-daylight'),'click',async()=>{
    const button=$('.surface-daylight');button.disabled=true;
    const wasPlaying=clock.playing;clock.playing=false;clock.suspend();
    try {
      const time=await nextDaylightAsync(site,clock.time,provider,{signal:events.signal,isOccluded:terrainOccludes});
      if(disposed)return;
      if(time===null){notice('未来两个当地太阳日内，太阳仍未升到适合观景的高度。');return;}
      if(!clock.setTime(time)){notice('寻找日照所需的星历未加载，请再次点击日照重试。');return;}
      skyTime=null;resetExposure=true;
    } catch(error) {
      if(disposed)return;
      notice(error instanceof MissingEphemerisError?'寻找日照所需的星历未加载，请再次点击日照重试。':'暂时无法查找下一次日照。');
    } finally {
      if(!disposed){clock.playing=wasPlaying;clock.suspend();button.disabled=false;invalidate();}
    }
  });
  listen($('.surface-reset'),'click',()=>{setMagnification(MIN_MAGNIFICATION);aim(site.initialHeading,initialPitch());});
  listen(root,'keydown',event=>{
    if(event.key==='Escape') {event.preventDefault();event.stopPropagation();dismiss();return;}
    if (journey.phase!=='landed'||!$('.surface-details').hidden||/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
    if (event.target.matches('.surface-canvas canvas') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const zoom = { '+': magnification * 1.2, '=': magnification * 1.2, '-': magnification / 1.2, '0': MIN_MAGNIFICATION }[event.key];
      if (zoom !== undefined) { event.preventDefault(); setMagnification(zoom); return; }
    }
    const moves={ArrowLeft:[-3,0],ArrowRight:[3,0],ArrowUp:[0,3],ArrowDown:[0,-3]};
    if (moves[event.key]) {event.preventDefault();motion=null;heading+=moves[event.key][0]/magnification;pitch+=moves[event.key][1]/magnification;invalidate();}
  });

  async function texture(url, attempts = 2) {
    let failure;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const result = await new THREE.TextureLoader().loadAsync(url);
        if(disposed){result.dispose();throw new Error('观景已关闭');}
        textures.add(result);result.colorSpace=THREE.SRGBColorSpace;
        result.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
        return result;
      } catch (error) {
        if (disposed) throw error;
        failure = error;
        if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, 600 * attempt));
      }
    }
    throw failure;
  }
  async function panorama(url) {
    const optimized = optimizedPanoramas[url];
    if (optimized) {
      try { return await texture(optimized); }
      catch (error) { if (disposed) throw error; }
    }
    return texture(url);
  }
  function applyPanorama(ground) {
    const mask=document.createElement('canvas');mask.width=512;mask.height=256;
    const context=mask.getContext('2d',{willReadFrequently:true});
    context.drawImage(ground.image,0,0,512,256);
    groundMask=context.getImageData(0,0,512,256).data;
    ground.wrapS=THREE.RepeatWrapping;
    root.dataset.panoramaWidth=String(ground.image.width);
    if (domeMaterial) {
      const previous = domeMaterial.uniforms.panorama.value;
      domeMaterial.uniforms.panorama.value = ground;
      if (!phobosEclipse) {
        textures.delete(previous);
        previous.dispose();
      }
      invalidate();
    }
  }
  // The two Phobos panoramas share the planet, renderer and clock. Keep the
  // current one on screen until a new one has decoded, then swap atomically.
  const stationMaps = new Map();
  async function switchStation(id) {
    const next = resolveLandingSite(id);
    if (!phobosEclipse || next?.id !== 'phobos' || !phobosEclipse.stations.includes(id)) return;
    const map = stationMaps.get(id) ?? await panorama(next.texture);
    if (disposed || journey.phase !== 'landed') return;
    stationMaps.set(id, map);
    applyPanorama(map);
    site = next;
    domeMaterial.uniforms.center.value = rad(site.panoramaCenter);
    $('.surface-location .surface-eyebrow').textContent = site.english;
    $('.surface-location small').textContent = site.title;
    $('.surface-details h2').textContent = site.title;
    $('.surface-description').textContent = site.description;
    $('.surface-site-notes').textContent = site.notes;
    $('.surface-coordinates').textContent = `${site.latitude.toFixed(4)}° N / ${site.longitude.toFixed(4)}° E`;
    frame = surfaceFrame(site, new Date(clock.time), provider);
    resetExposure = true;
    invalidateSky();
    return frame;
  }
  async function load() {
    try {
      await gate.wait(new Date(clock.time));
      if(disposed)return;
      frame=surfaceFrame(site,new Date(clock.time),provider);
      lastReadout="";
      renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:false,powerPreference:'low-power'});
      renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.setSize(innerWidth,innerHeight);
      renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;
      const canvas=renderer.domElement;
      canvas.setAttribute('aria-label',`${site.name}固定观景点，拖动改变朝向，滚轮或双指缩放`);canvas.tabIndex=0;
      $('.surface-canvas').append(canvas);
      const compact=innerWidth<=760||renderer.capabilities.maxTextureSize<(site.textureWidth||8192);
      const groundUrl=compact?(site.mobileTexture||site.texture):site.texture;
      const previewUrl = !phobosEclipse && panoramaPreviews[groundUrl];
      // The parent's texture comes from the same catalogue key the solar-system view
      // starts from, so one world cannot be drawn from two different images.
      const parentUrl=bodyTexturePath(site.parent);
      let showedPreview = Boolean(previewUrl);
      const groundPending = previewUrl ? texture(previewUrl).catch(error=>{
        if(disposed)throw error;
        showedPreview = false;
        return panorama(groundUrl);
      }) : panorama(groundUrl);
      const parentMap = !previewUrl && parentUrl ? texture(parentUrl).catch(()=>null) : null;
      const parentClouds = site.parentClouds ? texture(site.parentClouds).catch(()=>null) : null;
      const cloudLayer = site.cloudLayer ? texture(site.cloudLayer).catch(()=>null) : null;
      const ground = await groundPending;
      if(disposed)return;
      applyPanorama(ground);
      const dome=new THREE.Mesh(new THREE.SphereGeometry(100,128,64),new THREE.ShaderMaterial({
        uniforms:{panorama:{value:ground},center:{value:rad(site.panoramaCenter)},daylight:{value:1},activityTime:{value:0},lava:{value:site.activity==='lava'?1:0},
          auroraBounce:{value:site.activity==='earth-aurora'?1:0},
          tychoBeacon:{value:site.siteId==='moon-tycho'&&isSongbird2077Active(clock.time)?1:0},
          reducedMotion:{value:reducedMotion?1:0},
          atmoKind:{value:{mars:1,titan:2,pluto:3,venus:4,earth:5,triton:6}[site.atmosphere]||0},sunAlt:{value:0},
          sun:{value:frame.targets.Sun.direction.clone()},eclipse:{value:1},wind:{value:new THREE.Vector3()}},
        vertexShader:'varying vec3 direction; void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:`uniform sampler2D panorama;uniform float center;uniform float daylight;uniform float activityTime;uniform float lava;
          uniform float auroraBounce;uniform float tychoBeacon;uniform float reducedMotion;uniform float atmoKind;uniform float sunAlt;
          uniform vec3 sun;uniform float eclipse;uniform vec3 wind;varying vec3 direction;
          ${earthAtmosphereGLSL}
          ${marsAtmosphereGLSL}
          ${titanAtmosphereGLSL}
          ${venusAtmosphereGLSL}
          ${cryoAtmosphereGLSL}
          void main(){vec3 d=normalize(direction);vec2 uv=vec2((atan(d.x,-d.z)-center)/6.28318530718+.5,.5+asin(clamp(d.y,-1.,1.))/3.14159265359);
          // Correct the longitude derivative across the wrap, avoiding a
          // full-texture mip sample that would draw a vertical seam in the sky.
          vec2 dx=dFdx(uv),dy=dFdy(uv);dx.x-=round(dx.x);dy.x-=round(dy.x);
          vec4 c=textureGrad(panorama,uv,dx,dy);if(c.a<.03)discard;
          float hot=lava*step(c.g*3.,c.r)*step(c.b*2.,c.g)*step(.12,c.r)*(1.-step(.18,c.g));
          vec3 emission=hot*c.rgb*(.7+.2*sin(mod(activityTime,86400.)*.0007+uv.x*31.));
          float inPuck=1.-smoothstep(.010,.024,length(vec2(fract(uv.x)-.7087,uv.y-.1670)));
          float cyanLed=tychoBeacon*inPuck*step(c.r*1.28,c.b)*step(c.r*1.08,c.g)*step(.32,c.b);
          float beaconPulse=mix(.65+.28*sin(mod(activityTime,86400.)*.0015),.82,reducedMotion);
          emission+=cyanLed*vec3(.38,.88,1.)*beaconPulse;
          vec3 tint=mix(vec3(.7,.79,1.),vec3(1.),smoothstep(.015,.25,daylight));
          if(atmoKind>.5&&atmoKind<1.5)tint=marsLightTint(sunAlt,daylight);
          else if(atmoKind>1.5&&atmoKind<2.5)tint=titanLightTint(sunAlt,daylight);
          else if(atmoKind>3.5&&atmoKind<4.5)tint=venusLightTint(sunAlt,daylight);
          else if(atmoKind>4.5&&atmoKind<5.5)tint=earthLightTint(sunAlt,daylight);
          // Subtle real-time micro-relief directional solar response so fixed panoramas
          // react coherently as the Sun sweeps across the horizon (gated off at night/opaque haze).
          float reliefGate=smoothstep(.02,.28,daylight)*(1.-step(1.5,atmoKind)*step(atmoKind,2.5))*(1.-step(3.5,atmoKind)*step(atmoKind,4.5));
          if(reliefGate>.005){
            vec2 du=vec2(1./2048.,0.),dv=vec2(0.,1./1024.);
            vec4 sR=textureGrad(panorama,vec2(fract(uv.x+du.x),uv.y),dx,dy);
            vec4 sL=textureGrad(panorama,vec2(fract(uv.x-du.x),uv.y),dx,dy);
            vec4 sU=textureGrad(panorama,vec2(uv.x,min(uv.y+dv.y,.998)),dx,dy);
            vec4 sD=textureGrad(panorama,vec2(uv.x,max(uv.y-dv.y,.002)),dx,dy);
            float lumC=dot(c.rgb,vec3(.299,.587,.114));
            float gx=(sR.a>.5?dot(sR.rgb,vec3(.299,.587,.114)):lumC)-(sL.a>.5?dot(sL.rgb,vec3(.299,.587,.114)):lumC);
            float gy=(sU.a>.5?dot(sU.rgb,vec3(.299,.587,.114)):lumC)-(sD.a>.5?dot(sD.rgb,vec3(.299,.587,.114)):lumC);
            vec3 horiz=normalize(vec3(d.x,0.,d.z)+vec3(1e-5,0.,0.));
            vec3 tangE=vec3(-horiz.z,0.,horiz.x);
            vec3 microN=normalize(vec3(0.,1.,0.)+tangE*(gx*2.8)+horiz*(gy*2.2));
            float lowSun=1.-smoothstep(4.,38.,sunAlt);
            float microShade=mix(1.,.86+.28*clamp(dot(microN,normalize(sun)),0.,1.)+.08*lowSun*pow(max(dot(horiz,normalize(vec3(sun.x,0.,sun.z)+vec3(1e-5,0.,0.))),0.),3.),reliefGate*(.45+.55*lowSun));
            c.rgb*=microShade;
          }
          c.rgb*=daylight*tint;
          if(auroraBounce>.5){
            float aurNight=1.-smoothstep(-10.,-1.5,sunAlt);
            float snowReflect=smoothstep(.12,.65,dot(c.rgb/max(daylight,.001),vec3(.25,.4,.35)));
            float northBias=.55+.45*clamp(-d.z,0.,1.);
            c.rgb+=vec3(.022,.105,.058)*aurNight*northBias*(.35+.65*snowReflect);
          }
          if(atmoKind>.5){
            // Measure actual distance below the panorama's skyline cutout so atmospheric
            // distance haze clings strictly to distant ridges regardless of horizon elevation.
            float skyAbove1=1.-textureGrad(panorama,vec2(uv.x,min(uv.y+.014,.998)),dx,dy).a;
            float skyAbove2=1.-textureGrad(panorama,vec2(uv.x,min(uv.y+.042,.998)),dx,dy).a;
            float skyAbove3=1.-textureGrad(panorama,vec2(uv.x,min(uv.y+.085,.998)),dx,dy).a;
            float nearSkyline=clamp(skyAbove1*.58+skyAbove2*.30+skyAbove3*.18,0.,1.);
            vec3 hDir=normalize(vec3(d.x,max(d.y,.012),d.z));
            if(atmoKind<1.5){
              float ridgeHaze=marsHorizonHazeFactor(d,sunAlt);
              if(ridgeHaze>.001)c.rgb=mix(c.rgb,marsSkyColour(hDir,sun,sunAlt,eclipse,wind),ridgeHaze);
            }else if(atmoKind<2.5){
              float ridgeHaze=titanHorizonHazeFactor(d,sunAlt)*nearSkyline;
              if(ridgeHaze>.001)c.rgb=mix(c.rgb,titanSkyColour(hDir,sun,sunAlt,eclipse,wind),ridgeHaze);
            }else if(atmoKind<3.5){
              float ridgeHaze=cryoHorizonHazeFactor(d,sunAlt,0.)*nearSkyline;
              if(ridgeHaze>.001)c.rgb=mix(c.rgb,cryoSkyColour(hDir,sun,sunAlt,eclipse,0.),ridgeHaze);
            }else if(atmoKind<4.5){
              float ridgeHaze=venusHorizonHazeFactor(d,sunAlt)*nearSkyline;
              if(ridgeHaze>.001)c.rgb=mix(c.rgb,venusSkyColour(hDir,sun,sunAlt,eclipse,wind),ridgeHaze);
            }else if(atmoKind>5.5){
              float ridgeHaze=cryoHorizonHazeFactor(d,sunAlt,1.)*nearSkyline;
              if(ridgeHaze>.001)c.rgb=mix(c.rgb,cryoSkyColour(hDir,sun,sunAlt,eclipse,1.),ridgeHaze);
            }
          }
          c.rgb+=emission;gl_FragColor=c;
          #include <colorspace_fragment>
          }`,
        side:THREE.BackSide,transparent:true,depthWrite:false,depthTest:false,
      }));dome.renderOrder=20;domeMaterial=dome.material;scene.add(dome);
      syncSurfaceEasterState();
      sky=createSurfaceSky({scene,renderer,site,groundMaterial:dome.material,signal:events.signal,provider,initialFrame:frame,
        phobosEclipse, createProminences:showSolarActivity?createSolarProminences:undefined,
        onCatalogueReady:invalidateSky,
        onShapeError:()=>{notice('部分天体的外形数据未加载，已暂时隐藏。');invalidate();},
        onCatalogueError:()=>{notice('完整星表暂未加载，已显示主要亮星。');invalidate();}});
      finishSurfaceLoading = () => {
        const apply = (pending, update) => {
          void pending?.then(value=>{
            if (value && !disposed && journey.phase === 'landed') {
              update(value);
              invalidateSky();
            }
          }).catch(()=>{});
        };
        if (showedPreview) apply(panorama(groundUrl),applyPanorama);
        apply(parentMap || (parentUrl && texture(parentUrl)),sky.setParentMap);
        apply(parentClouds,sky.setParentClouds);
        apply(cloudLayer,sky.setCloudLayer);
      };
      listen(canvas,'pointerdown',event=>{
        if (journey.phase !== 'landed' || event.button !== 0 || viewPointers.size >= 2) return;
        const first = viewPointers.values().next().value;
        if (first && (first.type !== 'touch' || event.pointerType !== 'touch')) return;
        motion = null;
        viewPointers.set(event.pointerId, { x: event.clientX, y: event.clientY, type: event.pointerType });
        canvas.setPointerCapture(event.pointerId);
        if (!first) canvas.focus({ preventScroll: true });
      });
      listen(canvas,'pointermove',event=>{
        const pointer = viewPointers.get(event.pointerId);
        if (!pointer) return;
        const { clientX: x, clientY: y } = event;
        if (viewPointers.size === 2) {
          const [first, second] = viewPointers.values();
          const other = first === pointer ? second : first;
          const previousDistance = Math.max(1, Math.hypot(pointer.x - other.x, pointer.y - other.y));
          const nextDistance = Math.max(1, Math.hypot(x - other.x, y - other.y));
          setMagnification(magnification * nextDistance / previousDistance);
        } else {
          const degreesPerPixel = camera.getEffectiveFOV() / innerHeight;
          heading -= (x - pointer.x) * degreesPerPixel;
          pitch += (y - pointer.y) * degreesPerPixel;
          invalidate();
        }
        pointer.x = x;
        pointer.y = y;
      });
      for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture'])
        listen(canvas, eventName, event => viewPointers.delete(event.pointerId));
      listen(canvas, 'wheel', event => {
        event.preventDefault();
        if (journey.phase !== 'landed') return;
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
        if (event.deltaY === 0) return;
        setMagnification(magnification * Math.exp(-event.deltaY * unit / 500));
      }, { passive: false });
      listen(canvas,'contextmenu',event=>event.preventDefault());
      listen(canvas,'webglcontextlost',event=>{
        event.preventDefault();loaded=false;clock.playing=false;viewPointers.clear();
        journey.enter('error');invalidate();notice('观景画面已中断，请返回轨道重新进入。');
      });
      listen(window,'resize',()=>{
        if(!motion && Math.abs(heading-site.initialHeading)<.1 && Math.abs(pitch-resetPitch)<.1) pitch=initialPitch();
        resetPitch=initialPitch();
        camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);invalidate();
      });
      listen($('.surface-photo'),'click',()=>{
        if(!loaded||journey.phase!=='landed')return;
        drawSurface();
        const photo=document.createElement('canvas');photo.width=canvas.width;photo.height=canvas.height;
        const context=photo.getContext('2d');context.drawImage(canvas,0,0);
        const scale=photo.width/innerWidth;
        context.scale(scale,scale);context.fillStyle='rgba(0,0,0,.65)';context.fillRect(0,innerHeight-98,innerWidth,98);
        context.fillStyle='#eee';context.font='15px sans-serif';context.fillText(`星际图鉴 · ${site.name} / ${site.title}`,20,innerHeight-68,innerWidth-40);
        context.font='11px sans-serif';context.fillStyle='#b9bac0';context.fillText(`${site.provenance} · ${displayMagnification()}× / 纵向 ${camera.getEffectiveFOV().toFixed(1)}° · ${new Date(clock.time).toISOString().replace('T',' ').slice(0,19)} UTC`,20,innerHeight-43,innerWidth-40);
        context.fillText(site.credit,20,innerHeight-22,innerWidth-40);
        photo.toBlob(blob=>{
          if(disposed)return;
          if(!blob){notice('照片生成失败，请再试一次。');return;}
          const url=URL.createObjectURL(blob),link=document.createElement('a');
          link.href=url;link.download=`space-atlas-${siteId}.png`;link.click();
          setTimeout(()=>URL.revokeObjectURL(url),1000);
          const easterTargets = sky?.getEasterEggTargets?.();
          const framedEarth = site.siteId === 'moon-tycho' && (!$('.surface-target').hidden || !$('.surface-target-easter').hidden || Boolean(easterTargets?.crystalPalace?.visible && magnification >= 4));
          notice(framedEarth ? '照片已生成，已定格 2077 年第谷的地球与 L1 星火。' : '照片已生成，已开始下载。');
        },'image/png');
      });
      if (phobosEclipse) {
        stationMaps.set(site.siteId, ground);
        phobosEclipse.mount({
          root, clock, provider, listen, switchStation, notice,
          redraw() { resetExposure = true; invalidateSky(); },
          look(azimuth, altitude, zoom) {
            motion = null; heading = azimuth; pitch = altitude;
            setMagnification(zoom); invalidate();
          },
          frame,
        });
      }
      loaded=true;journey.ready();lastFrame=null;invalidate();
    } catch(error) {
      if(disposed)return;
      journey.fail();invalidate();
      if(error instanceof MissingEphemerisError)return;
      $('.surface-message').hidden=false;
      $('.surface-message').textContent=error.message || '观景暂时无法打开，请返回轨道重试。';
    }
  }
  if (initialLook?.zoom) setMagnification(initialLook.zoom);
  updateReadout();invalidate();
  load();
  return { dispose, getTime:()=>clock.time, snapshot:()=>{
    const easterTargets = sky?.getEasterEggTargets?.() || { active: isSongbird2077Active(clock.time), crystalPalace: null, tychoEcho: null };
    return {siteId:site.siteId,body:site.id,date:clock.time,playing:clock.playing,rate:clock.rate,direction:clock.direction,heading,pitch,magnification,fieldOfView:camera.getEffectiveFOV(),cameraZoom:camera.zoom,ephemeris:root.dataset.ephemeris,
      ...(phobosEclipse ? { eclipse: phobosEclipse.snapshot() } : {}),
      observerKm:frame?.observerKm.toArray(),centerKm:frame?.centerKm.toArray(),
      starfield:sky?.starfieldSnapshot() ?? null,
      constellations: constellationsOn,
      ...(haze ? { occator: { enabled: hazeEnabled, strength: hazeStrength, rate: hazeRate, time: hazeTime } } : {}),
      targets:frame&&Object.fromEntries(Object.entries(frame.targets).map(([name,target])=>[name,{direction:target.direction.toArray(),distanceKm:target.distanceKm,angularDiameter:target.angularDiameter}])),
      easterEgg:{
        songbird2077: Boolean(easterTargets.active),
        crystalPalaceVisible: Boolean(easterTargets.crystalPalace?.visible),
        crystalPalaceLabelVisible: Boolean($('.surface-target-easter') && !$('.surface-target-easter').hidden),
        tychoEchoVisible: Boolean(easterTargets.tychoEcho?.visible),
        audioPlaying: Boolean(surfaceRadio?.isPlaying()),
      },
      accuracy:frame?.accuracy};
  } };
}
