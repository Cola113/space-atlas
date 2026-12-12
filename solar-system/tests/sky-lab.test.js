import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dayNumber, dayUTC, marsAt, marsLoop, MARS_END, starPosition, venusAt } from '../src/sky-lab/planets.js';
import { SOL_DAYS, solarDate, sunPath } from '../src/sky-lab/sun-path.js';
import { landingSites, surfaceFrame } from '../src/surface/geometry.js';
import { PhysicalState } from '../src/physics/state.js';

const near = (value, reference, tolerance) =>
  assert.ok(Math.abs(value - reference) < tolerance, `${value} not within ${tolerance} of ${reference}`);

// Offline reference samples queried from https://ssd.jpl.nasa.gov/api/horizons.api
// (2026-12-12). Not generated from the app. No live network requests in tests.
test('Mars: Earth-centred J2000 direction & velocity agree with JPL MAR099/DE441', () => {
  // COMMAND=499 CENTER=500@399 EPHEM_TYPE=VECTORS REF_PLANE=ECLIPTIC
  // REF_SYSTEM=ICRF VEC_CORR=NONE OUT_UNITS=AU-D TIME_TYPE=UT VEC_TABLE=2.
  // atan2(y,x), atan2(z,hypot(x,y)), |r| million km, dλ/dt deg/day.
  for (const [date, lon, lat, dist, rate] of [
    ['2024-09-19', 97.96049, .25642, 197.4931, .56526],
    ['2024-12-06', 125.81672, 2.77479, 115.8604, .01297],
    ['2024-12-07', 125.82303, 2.82052, 114.9519, -.00036],
    ['2025-01-16', 115.90245, 4.28348, 96.2797, -.39993],
    ['2025-02-24', 106.66342, 3.69207, 123.1244, -.00104],
    ['2025-02-25', 106.66857, 3.66210, 124.2660, .01132],
    ['2025-05-18', 133.44477, 1.68082, 235.6635, .50373],
  ]) {
    const s = marsAt(dayNumber(date));
    near(s.lon, lon, .002); near(s.lat, lat, .002);
    near(s.distanceKm / 1e6, dist, .006); near(s.rate, rate, .0001);
    assert.equal(Math.sign(s.rate), Math.sign(rate));
  }
});

test('The two stations bracket opposition; both planets go forward even when Mars appears to retreat', () => {
  const loop = marsLoop();
  assert.equal(MARS_END, 241);
  assert.equal(loop.days.length, 242);
  // Both sign changes bracketed by half-hour JPL vector samples.
  near(loop.first.day, dayNumber('2024-12-06T23:15:00Z'), 15 / 1440);
  near(loop.last.day, dayNumber('2025-02-24T02:15:00Z'), 16 / 1440);
  near(loop.first.lon - loop.last.lon, 19.15966, .002);
  near(loop.opposition.day, dayNumber('2025-01-16'), .2);
  assert.ok(loop.opposition.rate < -.39);
  for (const s of loop.days) {
    for (const p of [s.earth, s.mars]) assert.ok(p.x * p.vy - p.y * p.vx > 0);
    assert.equal(s.rate < 0, s.day > loop.first.day && s.day < loop.last.day);
  }
  const { stars } = JSON.parse(readFileSync(new URL('../../public/solar-system/sky/hyg-v41-mag65.json', import.meta.url)));
  const pollux = starPosition(stars.find(([id]) => id === 37718));
  near(pollux.lon, 113.216, .01); near(pollux.lat, 6.684, .01);
  assert.ok(pollux.lat > Math.max(...loop.days.map(s => s.lat)));
});

// COMMAND=299 CENTER=500@399 EPHEM_TYPE=OBSERVER QUANTITIES='10,13,16,23'.
// Horizons includes light-time/aberration; tolerances allow geometric offsets.
test('Venus: same-scale disc size, illuminated fraction and elongation match DE441 samples', () => {
  for (const [date, diameter, pct, elongation, sunPA] of [
    ['2024-09-19', 11.68327, 87.58213, 28.4430, 290.84],
    ['2025-01-10', 24.38723, 51.09596, 47.1686, 248.81],
    ['2025-02-16', 39.83300, 26.40242, 39.8793, 241.31],
    ['2025-03-16', 58.12751, 2.90284, 14.0541, 209.61],
    ['2025-03-23', 59.46989, 1.03603, 8.4151, 156.82],
    ['2025-04-23', 41.52051, 22.09640, 36.7078, 70.01],
    ['2025-05-31', 24.16294, 48.95549, 45.8783, 66.47],
  ]) {
    const s = venusAt(dayNumber(date));
    near(s.diameter, diameter, .01); near(s.fraction * 100, pct, .02);
    near(s.elongation, elongation, .02); near(s.light.length(), 1, 1e-10);
    // Horizons SN.ang, measured east of celestial north. Canvas x and y
    // point west and south. An inverted panel must fail even with correct k.
    const positionAngle = Math.atan2(-s.light.x, -s.light.y) * 180 / Math.PI;
    near((positionAngle + 360) % 360, sunPA, .12);
    assert.equal(s.light.x > 0, date < '2025-03-23', 'The sunlit limb changes sides');
  }
});

test('The analytic disc and sky calculations agree with the shared physical and surface frames', () => {
  const provider = new PhysicalState();
  try {
    for (const day of [0, 119, 241]) {
      const frame = provider.frame(dayUTC(day)), earth = frame.bodies.get('earth').positionKm;
      const mars = frame.bodies.get('mars').positionKm, venus = frame.bodies.get('venus').positionKm;
      near(marsAt(day).distanceKm, mars.distanceTo(earth), 1e-5);
      near(venusAt(day).distanceKm, venus.distanceTo(earth), 1e-5);
      for (const id of ['earth', 'mars']) {
        const reference = surfaceFrame(landingSites[id], solarDate(id, day, 540), provider).targets.Sun;
        const projected = sunPath(id, 540).samples[day];
        assert.ok(reference.direction.distanceTo(projected.direction) < 1e-10);
      }
    }
  } finally { provider.dispose(); }
});

// COMMAND=10 EPHEM_TYPE=OBSERVER APPARENT=AIRLESS QUANTITIES=4.
// coord@399 SITE_COORD='-155.4681,19.8207,4.207'; coord@499 '-137.41,-4.85,0'
// (Horizons reports the latter as 222.59°W). The atlas uses spherical sites,
// no light-time or apparent corrections. Timestamps rounded to nearest second.
test('Earth and Mars fixed mean solar clocks: JPL topocentric Sun at 09:00 LMST', () => {
  const earth = sunPath('earth', 540), mars = sunPath('mars', 540);
  assert.equal(earth.samples.length, 365); assert.equal(mars.samples.length, 669);
  for (const [path, day, utc, az, alt] of [
    [earth, 0, '2025-01-01T19:21:52Z', 131.3981, 28.0476],
    [earth, 78, '2025-03-20T19:21:52Z', 107.4521, 40.1469],
    [earth, 171, '2025-06-21T19:21:52Z', 76.5839, 47.7330],
    [earth, 354, '2025-12-21T19:21:52Z', 132.7694, 28.6740],
    [mars, 0, '2025-01-01T04:45:16Z', 73.6847, 36.9168],
    [mars, 171, '2025-06-25T21:34:42Z', 51.2045, 40.9114],
    [mars, 354, '2025-12-30T22:19:12Z', 96.3722, 54.9267],
    [mars, 668, '2026-11-18T13:29:39Z', 73.8349, 36.8821],
  ]) {
    const s = path.samples[day];
    near(s.date.getTime(), Date.parse(utc), 550);
    near(s.azimuth, az, .02); near(s.altitude, alt, .02);
  }
  const elapsed = mars.samples.at(-1).date - mars.samples[0].date;
  near(elapsed, 668 * SOL_DAYS * 86400000, 1);
  near(Math.min(...earth.samples.map(s => s.minutesFast)), -14.2, .2);
  near(Math.max(...mars.samples.map(s => s.minutesFast)), 40, .2);
});

test('A fixed, level projection keeps zenith paths continuous and excludes below-horizon suns', () => {
  for (const id of ['earth', 'mars']) {
    for (const hour of [4, 6, 9, 12, 18, 20]) {
      const path = sunPath(id, hour * 60);
      assert.equal(path.visible === 0, hour === 4 || hour === 20);
      for (const [i, s] of path.samples.entries()) {
        assert.equal(s.above, s.altitude > 0);
        assert.equal(s.above, s.y < path.horizon);
        if (i > 0) assert.ok(Math.hypot(s.x - path.samples[i - 1].x, s.y - path.samples[i - 1].y) < .015);
      }
    }
  }
});
