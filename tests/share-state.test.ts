import assert from 'node:assert/strict';
import { test } from 'node:test';
import { observationURL, readObservationShare, ORION_VIEW_CONE, type OrionShare, type BlackHoleShare, type OrbitShare, type SharePolicy, type SurfaceShare } from '../platform/share-state.ts';

const origin = 'https://atlas.example';
const date = Date.UTC(1969, 6, 20, 20, 17, 40, 125);
const policy: SharePolicy = {
  rates: [500, 1000, 5000, 20000, 100000], defaultRate: 1000, dateLimit: 8e13, zoomRange: [1, 8],
  validBody: id => ['earth', 'moon'].includes(id),
  validLandmark: (body, id) => body === 'moon' && id === 'tycho',
  validSite: (id, time) => id === 'earth' || (id === 'moon-tycho' && time >= Date.UTC(2077, 0, 1)),
};
const readSolar = (url: string) => readObservationShare(new URL(url, origin).search, 'solar-system', policy);
const readBlackHole = (url: string) => readObservationShare(new URL(url, origin).search, 'black-hole');

test('orbit link round-trips the signed UTC instant, landmark, camera target and observing intent', () => {
  const state: OrbitShare = { kind: 'orbit', date, body: 'moon', landmark: 'tycho', playing: false,
    speed: 5000, direction: -1, follow: true, brief: false, dynamics: true,
    camera: { offset: [0.125, 0.75, -0.625], target: [0, -1.5, 0.5] } };
  const link = observationURL(origin + '/old?other=1#old', state);
  assert.match(link, /^https:\/\/atlas\.example\/solar-system\/\?v=1&t=-\d+&p=0/);
  assert.equal(new URL(link).searchParams.get('landmark'), 'tycho');
  assert.deepEqual(readSolar(link), { state: { ...state, mode: undefined }, warning: undefined });
});

test('surface and black-hole links preserve angular poses and scene-specific clock state', () => {
  const surface: SurfaceShare = { kind: 'surface', site: 'earth', date, playing: false, speed: 100000,
    direction: -1, heading: 359.987654, pitch: -12.34, zoom: 4.567891, dynamics: false };
  assert.deepEqual(readSolar(observationURL(origin, surface)), { state: surface, warning: undefined });
  const black: BlackHoleShare = { kind: 'black-hole', time: 143.23, playing: false, speed: 4, cruise: true,
    probe: 'spiral', probeEnabled: true, camera: { zoom: 1.2, polar: 1.225, azimuth: 0.55, target: [0.5, 0, 1] } };
  const { state, warning } = readBlackHole(observationURL(origin, black))!;
  assert.equal(warning, undefined);
  assert.equal(state?.kind, 'black-hole');
  if (state?.kind !== 'black-hole') return;
  assert.ok(Math.abs(state.camera!.azimuth - 0.55) < 1e-12);
  assert.deepEqual({ ...state, camera: { ...state.camera, azimuth: 0.55 } }, { ...black, spin: 0, mass: 'geometric' });
});

test('Kerr and Orion links retain spin, physical scale, waveband and the selected landmark', () => {
  const black: BlackHoleShare = { kind: 'black-hole', time: 32, playing: false, speed: 4, cruise: false,
    probe: 'isco', probeEnabled: true, spin: .998, mass: 'sgr', camera: { zoom: .28, polar: 2.55, azimuth: 0, target: [0, 0, 0] } };
  assert.deepEqual(readBlackHole(observationURL(origin, black)), { state: black, warning: undefined });
  const orion: OrionShare = { kind:'orion-nebula', time:26.5, playing:false, camera:{yaw:.17,pitch:-.23,zoom:2.5,u:.33,v:.625},
    landmark:'dark-bay',infrared:.64,exposure:1.35,stars:.93,split:true };
  const read = (url: string) => readObservationShare(new URL(url, origin).search, 'orion-nebula');
  assert.deepEqual(read(observationURL(origin, orion)), {state:orion, warning:undefined});
  const repaired = read('?v=1&cam=1~2~10~1~0&landmark=unknown&ir=1e100&exp=9');
  assert.ok(repaired?.warning);
  if (repaired?.state?.kind !== 'orion-nebula') assert.fail('Missing Orion state');
  const c = repaired.state.camera!;
  assert.ok(Math.abs(Math.hypot(c.yaw,c.pitch)-ORION_VIEW_CONE)<1e-12);
  assert.equal(c.zoom,3.5);
  assert.equal(repaired.state.landmark,undefined);
  assert.equal(repaired.state.infrared,0);
  assert.equal(repaired.state.exposure,2.2);
  const bad = readBlackHole('?v=1&spin=.2&spin=.4&mass=constructor');
  assert.ok(bad?.warning);
  assert.equal((bad.state as BlackHoleShare).spin,0);
  assert.equal((bad.state as BlackHoleShare).mass,'geometric');
});

test('links omit stable defaults and preserve required dates and site identifiers', () => {
  assert.equal(observationURL(origin, { kind: 'orbit', date: 0, playing: true, speed: 1000, direction: 1, follow: false }), `${origin}/solar-system/?v=1&t=0`);
  assert.equal(observationURL(origin, { kind: 'surface', site: 'earth', date: 0, playing: true, speed: 1000, direction: 1, zoom: 1 }), `${origin}/solar-system/?v=1&t=0&site=earth`);
  assert.equal(observationURL(origin, { kind: 'black-hole', time: 0, playing: true, speed: 1, cruise: false,
    probe: 'radial', probeEnabled: false, camera: { zoom: 1, polar: 1.31, azimuth: 0.32, target: [0, 0, 0] } }), `${origin}/black-hole/?v=1`);
  assert.equal(readSolar('/solar-system/?unrelated=1'), null);
});

test('the decoder handles old dates, unsupported versions, malformed parameters and expired sites', () => {
  for (const query of ['?v=0&t=0', '?v=2&t=0', '?v=1&v=1&t=0', '?t=0', '?v=1', '?v=%ZZ&t=0', '?v=1&t=bogus',
    '?v=1&t=99999999999999999999', '?v=1&t=0&t=1', '?v=1&t=0&site=moon-tycho', '?v=1&t=0&site=constructor',
    `?v=1&t=0&junk=${'z'.repeat(2100)}`]) {
    const result = readSolar(query);
    assert.equal(result?.state, null, query);
    assert.ok(result?.warning, query);
  }
  const result = readSolar('?v=1&t=0&body=moon&landmark=%E0%A4%A&cam=NaN~-1~&p=no&s=1e300&d=-0');
  const state = result?.state as OrbitShare;
  assert.equal(state.body, 'moon');
  assert.equal(state.landmark, undefined);
  assert.equal(state.camera, undefined);
  assert.equal(state.speed, 1000);
  assert.equal(state.playing, true);
  assert.ok(result?.warning);
  const unknown = readSolar('?v=1&t=0&body=not-a-world&landmark=tycho&cam=2~4~6');
  assert.ok(unknown?.warning);
  assert.equal((unknown?.state as OrbitShare).body, undefined);
  assert.equal((unknown?.state as OrbitShare).camera, undefined);
});

test('numeric boundary repairs clamp length, angle, zoom and time without non-finite values', () => {
  const surface = readSolar('?v=1&t=0&site=earth&h=-13&u=-120&z=300');
  const surfaceState = surface?.state as SurfaceShare;
  assert.ok(surface?.warning);
  assert.equal(surfaceState.heading, 347);
  assert.equal(surfaceState.pitch, -85);
  assert.equal(surfaceState.zoom, 8);
  const orbit = readSolar('?v=1&t=0&cam=4000~0~0~3000~-1400~0');
  assert.ok(orbit?.warning);
  assert.deepEqual((orbit?.state as OrbitShare).camera, { offset: [1000, 0, 0], target: [1200, -1200, 0] });
  const black = readBlackHole('?v=1&t=-3&cam=70~3~13~10~10~7&probe=missing&on=1');
  const blackState = black?.state as BlackHoleShare;
  assert.ok(black?.warning);
  assert.equal(blackState.time, 0);
  assert.equal(blackState.probe, 'radial');
  assert.equal(blackState.camera?.zoom, 5.19);
  assert.ok(Math.hypot(...blackState.camera!.target) <= 2.3 + 1e-12);
  assert.ok(Math.abs(blackState.camera!.azimuth) < Math.PI);
});

test('share links round-trip observatory labs, Tiangong pass state and M51 3D flight poses', () => {
  const labUrl = observationURL(origin, { kind: 'lab', lab: 'lunar-libration', position: 1.425, choice: 1 });
  assert.deepEqual(readSolar(labUrl), {
    state: { kind: 'lab', lab: 'lunar-libration', position: 1.425, choice: 1 },
    warning: undefined,
  });
  const badLab = readSolar('?v=1&lab=does-not-exist');
  assert.equal(badLab?.state, null);
  assert.ok(badLab?.warning);

  const tgUrl = observationURL(origin, { kind: 'tiangong', shot: 'dawn', offset: 245000, porthole: true });
  assert.deepEqual(readSolar(tgUrl), {
    state: { kind: 'tiangong', shot: 'dawn', offset: 245000, porthole: true },
    warning: undefined,
  });

  const m51Url = observationURL(origin, {
    kind: 'whirlpool-galaxy',
    camera: { u: 0.5, v: 0.5, zoom: 1 },
    pins: true,
    split: 50,
    flight: { azimuth: 0.42, elevation: 0.65, distance: 12.5, target: [1.2, -0.8], differential: true, phase: 0.35 },
  });
  const m51 = readObservationShare(new URL(m51Url).search, 'whirlpool-galaxy');
  assert.equal(m51?.warning, undefined);
  assert.equal(m51?.state?.kind, 'whirlpool-galaxy');
  if (m51?.state?.kind === 'whirlpool-galaxy') {
    assert.ok(Math.abs(m51.state.flight!.azimuth - 0.42) < 1e-12);
    assert.deepEqual({ ...m51.state.flight, azimuth: 0.42 }, {
      azimuth: 0.42, elevation: 0.65, distance: 12.5, target: [1.2, -0.8], differential: true, phase: 0.35,
    });
  }
  // Bare ?explore=1 without v=1 remains untouched so legacy direct links work without warnings.
  assert.equal(readObservationShare('?explore=1', 'whirlpool-galaxy'), null);
});
