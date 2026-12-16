import * as THREE from 'three';
import './spacecraft-layer.css';
import { overviewRadius } from './overview-scale.js';
import { AU_KM } from './physics/definitions.js';
import { equatorialDirection } from './sky-coordinates.js';

const DEG = Math.PI / 180;
const C_KM_S = 299792.458;
const DAY_MS = 86400000;
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

// Authoritative NASA/JPL mission trajectory parameters & asymptotic escape directions
// (J2000 equatorial RA/Dec). Positions beyond published flyby dates use asymptotic
// hyperbolic / osculating Keplerian propagation and are explicitly disclosed as
// mission-trajectory models rather than live DSN radiometric telemetry.
export const SPACECRAFT_MISSIONS = Object.freeze([
  {
    id: 'voyager-1',
    name: '旅行者 1 号',
    english: 'VOYAGER 1',
    agency: 'NASA / JPL',
    launchDate: '1977-09-05T12:56:00Z',
    color: '#67e8f9',
    kind: 'escape',
    // Post-Saturn escape asymptote (J2000, Ophiuchus): r(2026-01-01) ≈ 169.8 AU, v ≈ 3.57 AU/yr (~16.9 km/s)
    anchorDate: '2026-01-01T00:00:00Z',
    anchorAU: 169.8,
    speedAuPerYear: 3.57,
    raDeg: 258.2,
    decDeg: 12.1,
    waypoints: [
      { date: '1977-09-05T12:56:00Z', label: '发射', body: 'earth' },
      { date: '1979-03-05T12:05:00Z', label: '木星飞掠', body: 'jupiter' },
      { date: '1980-11-12T23:46:00Z', label: '土星飞掠', body: 'saturn' },
    ],
    summary: '人类走得最远的探测器，2012 年 8 月穿越日球层顶进入星际空间，正沿蛇夫座方向以约 16.9 km/s 驶离太阳系。',
    source: 'https://science.nasa.gov/mission/voyager/where-are-voyager-1-and-voyager-2-now/',
    caveat: '木土飞掠后采用 JPL 公布的渐近双曲逃逸速度与 J2000 方向推算，未计星际介质微弱阻力。',
  },
  {
    id: 'voyager-2',
    name: '旅行者 2 号',
    english: 'VOYAGER 2',
    agency: 'NASA / JPL',
    launchDate: '1977-08-20T14:29:00Z',
    color: '#38bdf8',
    kind: 'escape',
    // Post-Neptune escape asymptote (J2000, Pavo/Telescopium): r(2026-01-01) ≈ 141.9 AU, v ≈ 3.22 AU/yr (~15.3 km/s)
    anchorDate: '2026-01-01T00:00:00Z',
    anchorAU: 141.9,
    speedAuPerYear: 3.22,
    raDeg: 300.9,
    decDeg: -58.4,
    waypoints: [
      { date: '1977-08-20T14:29:00Z', label: '发射', body: 'earth' },
      { date: '1979-07-09T22:29:00Z', label: '木星飞掠', body: 'jupiter' },
      { date: '1981-08-26T03:24:00Z', label: '土星飞掠', body: 'saturn' },
      { date: '1986-01-24T17:59:00Z', label: '天王星飞掠', body: 'uranus' },
      { date: '1989-08-25T03:56:00Z', label: '海王星飞掠', body: 'neptune' },
    ],
    summary: '唯一造访全部四颗巨行星的探测器，2018 年 11 月穿越日球层顶，正向南天孔雀座方向进入星际空间。',
    source: 'https://science.nasa.gov/mission/voyager/where-are-voyager-1-and-voyager-2-now/',
    caveat: '1989 年海王星飞掠后采用 JPL 公布的渐近逃逸速度与方向模型。',
  },
  {
    id: 'new-horizons',
    name: '新视野号',
    english: 'NEW HORIZONS',
    agency: 'NASA / JHUAPL',
    launchDate: '2006-01-19T19:00:00Z',
    color: '#fbbf24',
    kind: 'escape',
    // Post-Arrokoth Kuiper Belt escape asymptote (Sagittarius): r(2026-01-01) ≈ 63.9 AU, v ≈ 2.86 AU/yr
    anchorDate: '2026-01-01T00:00:00Z',
    anchorAU: 63.9,
    speedAuPerYear: 2.86,
    raDeg: 287.2,
    decDeg: -20.4,
    waypoints: [
      { date: '2006-01-19T19:00:00Z', label: '发射', body: 'earth' },
      { date: '2007-02-28T05:43:00Z', label: '木星助推', body: 'jupiter' },
      { date: '2015-07-14T11:49:00Z', label: '冥王星飞掠', body: 'pluto' },
      { date: '2019-01-01T05:33:00Z', label: '阿罗科斯飞掠', body: 'arrokoth' },
    ],
    summary: '首次近距离测绘冥王星系统与柯伊伯带双瓣小天体阿罗科斯，目前正穿越外柯伊伯带迈向日球层顶。',
    source: 'https://pluto.jhuapl.edu/Mission/Where-is-New-Horizons.php',
    caveat: '阿罗科斯飞掠后按公布渐近速度与方向外推。',
  },
  {
    id: 'parker-solar-probe',
    name: '帕克太阳探测器',
    english: 'PARKER SOLAR PROBE',
    agency: 'NASA / JHUAPL',
    launchDate: '2018-08-12T07:31:00Z',
    color: '#fb923c',
    kind: 'kepler',
    // Final post-V7GA operational orbit (Dec 2024 onward): a=0.388 AU, e=0.881, q=0.046 AU (~9.86 R_sun), P=88 d
    aAU: 0.388,
    e: 0.881,
    incDeg: 3.39,
    nodeDeg: 185.0,
    argpDeg: 192.0,
    epochDate: '2024-12-24T11:53:00Z', // Perihelion #22 (closest approach)
    periodDays: 88.0,
    summary: '人类最接近太阳的探测器，自 2024 年底起每 88 天以约 192 km/s 掠过距日心 9.86 太阳半径（约 617 万 km）的日冕层。',
    source: 'https://science.nasa.gov/mission/parker-solar-probe/',
    caveat: '采用第 7 次金星助推后的最终 88 天高偏心轨道（e = 0.881）开普勒解析模型示意。',
  },
  {
    id: 'jwst',
    name: '韦布空间望远镜',
    english: 'JWST · SUN-EARTH L2',
    agency: 'NASA / ESA / CSA',
    launchDate: '2021-12-25T12:20:00Z',
    color: '#f472b6',
    kind: 'l2',
    summary: '运行在日地 L2 点（地球背日侧约 150 万公里）的大振幅三维晕轨道上，以五层遮阳罩同时屏蔽日地月热辐射观测深空红外宇宙。',
    source: 'https://webb.nasa.gov/content/about/orbit.html',
    caveat: '锚定实时地球日心位置，沿日地连线外推并叠加示意振幅以在总览中清晰可见。',
  },
  {
    id: 'juno',
    name: '朱诺号',
    english: 'JUNO · JUPITER POLAR',
    agency: 'NASA / JPL',
    launchDate: '2011-08-05T16:25:00Z',
    arrivalDate: '2016-07-05T03:53:00Z',
    color: '#a78bfa',
    kind: 'planet-orbiter',
    host: 'jupiter',
    periodDays: 33.0,
    summary: '沿高偏心极轨道环绕木星，贴近云顶数千公里穿透氨云探测木星引力场、深层极区气旋阵列与伽利略卫星。',
    source: 'https://www.missionjuno.swri.edu/',
    caveat: '锚定木星实时位置并以示意极轨展示（实际轨道倾角约 90°、当前周期约 33 天）。',
  },
  {
    id: 'europa-clipper',
    name: '欧罗巴快船',
    english: 'EUROPA CLIPPER',
    agency: 'NASA / JPL',
    launchDate: '2024-10-14T16:06:00Z',
    arrivalDate: '2030-04-11T00:00:00Z',
    color: '#34d399',
    kind: 'transfer',
    host: 'jupiter',
    summary: '2024 年发射、经火星（2025）与地球（2026）引力助推前往木星的大型旗舰任务，预计 2030 年抵达木星系统近掠木卫二近 50 次。',
    source: 'https://europa.nasa.gov/mission/about/',
    caveat: '2024—2030 巡航段以火星—地球—木星引力助推转移弧示意，抵达后锚定木星系统。',
  },
]);

function solveKepler(M, e) {
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 8; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const d = f / fp;
    E -= d;
    if (Math.abs(d) < 1e-10) break;
  }
  return E;
}

function eclipticToJ2000Eq(x, y, z) {
  const eps = 23.4392911 * DEG;
  const c = Math.cos(eps), s = Math.sin(eps);
  return new THREE.Vector3(x, y * c - z * s, y * s + z * c);
}

const toEpochMs = (date) => (date instanceof Date ? date.getTime() : Number(date));

/**
 * Evaluate a spacecraft's approximate heliocentric J2000 equatorial vector in AU,
 * plus mission phase label. Returns null if date is prior to launch.
 */
export function evaluateSpacecraftHelioAU(mission, date, physicalFrame) {
  const tMs = toEpochMs(date);
  if (!Number.isFinite(tMs)) return null;
  const launchMs = Date.parse(mission.launchDate);
  if (tMs < launchMs) return null;

  if (mission.kind === 'escape') {
    const dir = equatorialDirection(mission.raDeg * DEG, mission.decDeg * DEG);
    const anchorMs = Date.parse(mission.anchorDate);
    const yearsFromAnchor = (tMs - anchorMs) / (365.25 * DAY_MS);
    const distAU = Math.max(1.0, mission.anchorAU + mission.speedAuPerYear * yearsFromAnchor);
    return {
      helioAU: dir.multiplyScalar(distAU),
      distanceAU: distAU,
      phase: distAU > 120 ? '星际空间航行' : distAU > 30 ? '外太阳系 / 柯伊伯带巡航' : '行星际飞掠段',
    };
  }

  if (mission.kind === 'kepler') {
    const dtDays = (tMs - Date.parse(mission.epochDate)) / DAY_MS;
    const M = ((2 * Math.PI * dtDays) / mission.periodDays) % (2 * Math.PI);
    const E = solveKepler(M < 0 ? M + 2 * Math.PI : M, mission.e);
    const xOrb = mission.aAU * (Math.cos(E) - mission.e);
    const yOrb = mission.aAU * Math.sqrt(1 - mission.e * mission.e) * Math.sin(E);
    const w = mission.argpDeg * DEG, om = mission.nodeDeg * DEG, inc = mission.incDeg * DEG;
    const cw = Math.cos(w), sw = Math.sin(w), co = Math.cos(om), so = Math.sin(om), ci = Math.cos(inc), si = Math.sin(inc);
    const xe = (co * cw - so * sw * ci) * xOrb + (-co * sw - so * cw * ci) * yOrb;
    const ye = (so * cw + co * sw * ci) * xOrb + (-so * sw + co * cw * ci) * yOrb;
    const ze = (sw * si) * xOrb + (cw * si) * yOrb;
    const v = eclipticToJ2000Eq(xe, ye, ze);
    const r = v.length();
    return {
      helioAU: v,
      distanceAU: r,
      phase: r < 0.12 ? '近日点日冕穿越' : '高偏心日心轨道',
    };
  }

  if (mission.kind === 'l2') {
    const earth = physicalFrame?.bodies?.get('earth');
    if (!earth) return null;
    const eAU = earth.positionKm.clone().divideScalar(AU_KM);
    const radial = eAU.clone().normalize();
    // Real L2 is 0.01003 AU outward; add small halo modulation
    const tDays = (tMs - J2000_MS) / DAY_MS;
    const haloAng = (2 * Math.PI * tDays) / 180.0;
    const up = new THREE.Vector3(0, 0, 1);
    const tang = new THREE.Vector3().crossVectors(up, radial).normalize();
    const pos = eAU.clone()
      .addScaledVector(radial, 0.01003)
      .addScaledVector(tang, 0.0033 * Math.cos(haloAng))
      .addScaledVector(up, 0.0022 * Math.sin(haloAng));
    return {
      helioAU: pos,
      distanceAU: pos.length(),
      phase: '日地 L2 晕轨道运行',
      hostId: 'earth',
    };
  }

  if (mission.kind === 'planet-orbiter') {
    const arrivalMs = Date.parse(mission.arrivalDate);
    const host = physicalFrame?.bodies?.get(mission.host);
    const earth = physicalFrame?.bodies?.get('earth');
    if (!host || !earth) return null;
    const hAU = host.positionKm.clone().divideScalar(AU_KM);
    if (tMs >= arrivalMs) {
      return {
        helioAU: hAU.clone(),
        distanceAU: hAU.length(),
        phase: '木星极轨科学探测',
        hostId: mission.host,
        polarPhase: ((tMs - arrivalMs) / (mission.periodDays * DAY_MS)) * Math.PI * 2,
      };
    }
    const u = Math.max(0, Math.min(1, (tMs - launchMs) / (arrivalMs - launchMs)));
    const eAU = earth.positionKm.clone().divideScalar(AU_KM);
    const r = THREE.MathUtils.lerp(eAU.length(), hAU.length(), u * u * (3 - 2 * u));
    const dir = eAU.clone().normalize().lerp(hAU.clone().normalize(), u).normalize();
    return { helioAU: dir.multiplyScalar(r), distanceAU: r, phase: '深空巡航转移段' };
  }

  if (mission.kind === 'transfer') {
    const arrivalMs = Date.parse(mission.arrivalDate);
    const host = physicalFrame?.bodies?.get(mission.host);
    const earth = physicalFrame?.bodies?.get('earth');
    if (!host || !earth) return null;
    const hAU = host.positionKm.clone().divideScalar(AU_KM);
    if (tMs >= arrivalMs) {
      return {
        helioAU: hAU.clone(),
        distanceAU: hAU.length(),
        phase: '木星系统 / 木卫二飞掠探测',
        hostId: mission.host,
        polarPhase: ((tMs - arrivalMs) / (21 * DAY_MS)) * Math.PI * 2,
      };
    }
    const u = Math.max(0, Math.min(1, (tMs - launchMs) / (arrivalMs - launchMs)));
    // Spiral outward from 1 AU -> 1.52 AU (Mars GA 2025) -> 1.0 AU (Earth GA 2026) -> 5.2 AU (Jupiter 2030)
    const r = u < 0.15
      ? THREE.MathUtils.lerp(1.0, 1.55, u / 0.15)
      : u < 0.38
        ? THREE.MathUtils.lerp(1.55, 1.02, (u - 0.15) / 0.23)
        : THREE.MathUtils.lerp(1.02, hAU.length(), Math.pow((u - 0.38) / 0.62, 1.25));
    const targetAng = Math.atan2(hAU.y, hAU.x);
    const theta = targetAng - (1 - u) * Math.PI * 2.6;
    const v = eclipticToJ2000Eq(r * Math.cos(theta), r * Math.sin(theta), 0.04 * Math.sin(u * Math.PI));
    return {
      helioAU: v,
      distanceAU: v.length(),
      phase: u < 0.15 ? '飞向火星引力助推' : u < 0.38 ? '返回地球引力助推' : '奔向木星巡航段',
    };
  }
  return null;
}

export function formatLightTimeAU(au) {
  const seconds = (au * AU_KM) / C_KM_S;
  if (seconds < 60) return `${seconds.toFixed(1)} 秒`;
  const minutes = seconds / 60;
  if (minutes < 120) return `${minutes.toFixed(1)} 分钟`;
  const hours = minutes / 60;
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return `${h} 小时 ${m} 分`;
}

/**
 * Mount the lazy-loaded Deep-Space Spacecraft Trajectory Layer into the Solar System scene.
 */
export function createSpacecraftLayer({
  scene,
  host,
  objects,
  eclipticRotation,
  onFocusPosition,
  onStateChange,
}) {
  const group = new THREE.Group();
  group.name = 'Deep Space Spacecraft Layer';
  group.visible = false;
  scene.add(group);

  const layer = document.createElement('div');
  layer.className = 'spacecraft-overlay';
  layer.setAttribute('aria-label', '深空探测器位置');
  layer.hidden = true;
  host.append(layer);

  const card = document.createElement('section');
  card.className = 'spacecraft-card';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-labelledby', 'spacecraft-card-title');
  card.hidden = true;
  card.innerHTML = `
    <div class="spacecraft-card-head">
      <div>
        <span class="spacecraft-card-eyebrow"></span>
        <h3 id="spacecraft-card-title"></h3>
      </div>
      <button type="button" class="spacecraft-card-close" aria-label="关闭探测器资料">×</button>
    </div>
    <div class="spacecraft-card-metrics"></div>
    <p class="spacecraft-card-summary"></p>
    <p class="spacecraft-card-caveat"></p>
    <div class="spacecraft-card-actions">
      <button type="button" class="spacecraft-card-focus">镜头聚焦</button>
      <a class="spacecraft-card-link" target="_blank" rel="noopener noreferrer">NASA 任务资料 ↗</a>
    </div>
  `;
  host.append(card);

  const cardClose = card.querySelector('.spacecraft-card-close');
  const cardEyebrow = card.querySelector('.spacecraft-card-eyebrow');
  const cardTitle = card.querySelector('#spacecraft-card-title');
  const cardMetrics = card.querySelector('.spacecraft-card-metrics');
  const cardSummary = card.querySelector('.spacecraft-card-summary');
  const cardCaveat = card.querySelector('.spacecraft-card-caveat');
  const cardFocus = card.querySelector('.spacecraft-card-focus');
  const cardLink = card.querySelector('.spacecraft-card-link');

  let enabled = false;
  let disposed = false;
  let activeMission = null;
  let lastEvalMap = new Map();
  let lastWorldPos = new Map();

  const events = new AbortController();
  const closeCard = () => {
    activeMission = null;
    card.hidden = true;
    for (const item of entries) item.btn.classList.remove('active');
    onStateChange?.();
  };
  cardClose.addEventListener('click', closeCard, { signal: events.signal });
  cardFocus.addEventListener('click', () => {
    if (!activeMission) return;
    const wp = lastWorldPos.get(activeMission.id);
    if (wp) onFocusPosition?.(wp.clone(), activeMission);
  }, { signal: events.signal });

  const toScenePos = (helioAU) => {
    const rAU = helioAU.length();
    if (rAU < 1e-6) return new THREE.Vector3();
    const displayR = overviewRadius(rAU);
    return helioAU.clone().normalize().multiplyScalar(displayR).applyMatrix3(eclipticRotation);
  };

  // Build 3D trail + marker dot + DOM tag for each mission
  const entries = SPACECRAFT_MISSIONS.map((mission) => {
    const color = new THREE.Color(mission.color);
    const trailGeo = new THREE.BufferGeometry();
    const trailPositions = new Float32Array(96 * 3);
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    const trailMat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const trail = new THREE.Line(trailGeo, trailMat);
    trail.frustumCulled = false;
    group.add(trail);

    const markerGeo = new THREE.OctahedronGeometry(0.95, 0);
    const markerMat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const marker = new THREE.Mesh(markerGeo, markerMat);
    marker.visible = false;
    group.add(marker);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spacecraft-pin';
    btn.dataset.spacecraft = mission.id;
    btn.style.setProperty('--craft-color', mission.color);
    btn.innerHTML = `<span class="spacecraft-dot" aria-hidden="true"></span><span>${mission.name}</span>`;
    btn.hidden = true;
    btn.addEventListener('click', () => {
      activeMission = mission;
      for (const it of entries) it.btn.classList.toggle('active', it.mission === mission);
      refreshCard();
      card.hidden = false;
      const wp = lastWorldPos.get(mission.id);
      if (wp) onFocusPosition?.(wp.clone(), mission);
      onStateChange?.();
    }, { signal: events.signal });
    layer.append(btn);

    return { mission, trail, trailGeo, trailMat, marker, markerGeo, markerMat, btn };
  });

  function refreshCard() {
    if (!activeMission) return;
    const ev = lastEvalMap.get(activeMission.id);
    cardEyebrow.textContent = `${activeMission.english} · ${activeMission.agency}`;
    cardTitle.textContent = activeMission.name;
    cardMetrics.innerHTML = ev
      ? `<span>距太阳 ${ev.distanceAU.toFixed(2)} AU</span><span>单程光行时 ${formatLightTimeAU(ev.distanceAU)}</span><span>${ev.phase}</span>`
      : `<span>当前日期早于发射日（${activeMission.launchDate.slice(0, 10)}）</span>`;
    cardSummary.textContent = activeMission.summary;
    cardCaveat.textContent = `轨道说明：${activeMission.caveat}`;
    cardLink.href = activeMission.source;
  }

  const projected = new THREE.Vector3();
  const camPos = new THREE.Vector3();

  function setEnabled(next) {
    const val = Boolean(next);
    if (enabled === val) return;
    enabled = val;
    group.visible = enabled;
    layer.hidden = !enabled;
    if (!enabled) closeCard();
    onStateChange?.();
  }

  function update({ date, physicalFrame, camera, width, height, hidden = false }) {
    if (disposed || !enabled || !physicalFrame || !camera) return;
    group.visible = !hidden;
    layer.hidden = hidden;
    if (hidden) return;
    camera.getWorldPosition(camPos);

    for (const item of entries) {
      const { mission, trail, trailGeo, marker, btn } = item;
      const ev = evaluateSpacecraftHelioAU(mission, date, physicalFrame);
      lastEvalMap.set(mission.id, ev);
      if (!ev) {
        marker.visible = false;
        trail.visible = false;
        btn.hidden = true;
        continue;
      }

      let wp;
      if (ev.hostId && objects.has(ev.hostId)) {
        const hostObj = objects.get(ev.hostId);
        const hostPos = hostObj.root.position;
        if (mission.kind === 'l2') {
          const outDir = hostPos.clone().normalize();
          const offset = Math.max(hostObj.radius * 3.8, 3.2);
          wp = hostPos.clone().addScaledVector(outDir, offset);
        } else {
          const ang = ev.polarPhase || 0;
          const r = Math.max(hostObj.radius * 2.2, 2.5);
          wp = hostPos.clone().add(new THREE.Vector3(Math.cos(ang) * r * 0.4, Math.sin(ang) * r, Math.cos(ang) * r * 0.85));
        }
      } else {
        wp = toScenePos(ev.helioAU);
      }

      lastWorldPos.set(mission.id, wp);
      marker.position.copy(wp);
      const distCam = camPos.distanceTo(wp);
      const s = THREE.MathUtils.clamp(distCam * 0.009, 0.28, 3.8);
      marker.scale.setScalar(s);
      marker.visible = true;

      // Update trail polyline
      const posAttr = trailGeo.getAttribute('position');
      const steps = 64;
      if (mission.kind === 'escape') {
        const startMs = Date.parse(mission.launchDate);
        const endMs = toEpochMs(date);
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          const rAU = THREE.MathUtils.lerp(1.0, ev.distanceAU, frac);
          const dir = ev.helioAU.clone().normalize();
          // Gently curve inner departure from Earth orbit toward escape asymptote
          const pt = toScenePos(dir.multiplyScalar(rAU));
          posAttr.setXYZ(i, pt.x, pt.y, pt.z);
        }
        trailGeo.setDrawRange(0, steps + 1);
        trail.visible = endMs > startMs;
      } else if (mission.kind === 'kepler') {
        const baseMs = toEpochMs(date);
        for (let i = 0; i <= steps; i++) {
          const d = new Date(baseMs - (1 - i / steps) * mission.periodDays * DAY_MS);
          const ptEv = evaluateSpacecraftHelioAU(mission, d, physicalFrame);
          const pt = ptEv ? toScenePos(ptEv.helioAU) : wp;
          posAttr.setXYZ(i, pt.x, pt.y, pt.z);
        }
        trailGeo.setDrawRange(0, steps + 1);
        trail.visible = true;
      } else if (mission.kind === 'transfer' && !ev.hostId) {
        const startMs = Date.parse(mission.launchDate);
        const endMs = toEpochMs(date);
        for (let i = 0; i <= steps; i++) {
          const d = new Date(startMs + (endMs - startMs) * (i / steps));
          const ptEv = evaluateSpacecraftHelioAU(mission, d, physicalFrame);
          const pt = ptEv ? toScenePos(ptEv.helioAU) : wp;
          posAttr.setXYZ(i, pt.x, pt.y, pt.z);
        }
        trailGeo.setDrawRange(0, steps + 1);
        trail.visible = true;
      } else if (ev.hostId && objects.has(ev.hostId)) {
        const hostObj = objects.get(ev.hostId);
        const hostPos = hostObj.root.position;
        if (mission.kind === 'l2') {
          posAttr.setXYZ(0, hostPos.x, hostPos.y, hostPos.z);
          posAttr.setXYZ(1, wp.x, wp.y, wp.z);
          trailGeo.setDrawRange(0, 2);
          trail.visible = true;
        } else {
          const r = Math.max(hostObj.radius * 2.2, 2.5);
          for (let i = 0; i <= 48; i++) {
            const a = (i / 48) * Math.PI * 2;
            posAttr.setXYZ(i, hostPos.x + Math.cos(a) * r * 0.4, hostPos.y + Math.sin(a) * r, hostPos.z + Math.cos(a) * r * 0.85);
          }
          trailGeo.setDrawRange(0, 49);
          trail.visible = true;
        }
      } else {
        trail.visible = false;
      }
      posAttr.needsUpdate = true;

      // Project DOM pin
      projected.copy(wp).project(camera);
      if (projected.z >= -1 && projected.z <= 1 && Math.abs(projected.x) < 0.96 && Math.abs(projected.y) < 0.90) {
        const sx = (projected.x * 0.5 + 0.5) * width;
        const sy = (-projected.y * 0.5 + 0.5) * height;
        btn.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -125%)`;
        btn.hidden = false;
      } else {
        btn.hidden = true;
      }
    }

    if (activeMission && !card.hidden) refreshCard();
  }

  return {
    setEnabled,
    isEnabled: () => enabled,
    update,
    closeCard,
    dispose() {
      if (disposed) return;
      disposed = true;
      events.abort();
      for (const item of entries) {
        item.trailGeo.dispose();
        item.trailMat.dispose();
        item.markerGeo.dispose();
        item.markerMat.dispose();
      }
      scene.remove(group);
      layer.remove();
      card.remove();
    },
  };
}
