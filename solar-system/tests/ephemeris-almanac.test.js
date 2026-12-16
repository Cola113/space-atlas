import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLiveAlmanac, formatDaysAway } from '../src/ephemeris-almanac.js';
import { physicalState } from '../src/physics/state.js';

test('Live Ephemeris Almanac predicts verified 2026 solar/lunar eclipses, oppositions, elongations, and transits', () => {
  const events = computeLiveAlmanac(new Date('2026-07-01T00:00:00Z'), physicalState);
  assert.ok(events.length >= 8, `expected >= 8 events, got ${events.length}`);

  // Must be strictly chronological
  for (let i = 1; i < events.length; i++) {
    assert.ok(events[i].daysAway >= events[i - 1].daysAway, 'events must be sorted by daysAway');
  }

  // Known verified 2026-08-12 total solar eclipse (peak ~17:47 UTC)
  const solarEclipse = events.find((e) => e.id.startsWith('almanac-solar-eclipse-'));
  assert.ok(solarEclipse, 'found solar eclipse');
  assert.match(solarEclipse.title, /日全食/);
  assert.equal(solarEclipse.date.slice(0, 10), '2026-08-12');

  // Known verified 2026-08-28 partial lunar eclipse
  const lunarEclipse = events.find((e) => e.id.startsWith('almanac-lunar-eclipse-'));
  assert.ok(lunarEclipse, 'found lunar eclipse');
  assert.equal(lunarEclipse.date.slice(0, 10), '2026-08-28');

  // Venus greatest eastern elongation on 2026-08-15 (~45.9 deg)
  const venusElong = events.find((e) => e.id.startsWith('almanac-elong-venus-'));
  assert.ok(venusElong, 'found Venus elongation');
  assert.match(venusElong.title, /东大距/);
  assert.match(venusElong.brief, /4[456]\.\d°/);

  // Saturn opposition on 2026-10-04
  const saturnOpp = events.find((e) => e.id.startsWith('almanac-opp-saturn-'));
  assert.ok(saturnOpp, 'found Saturn opposition');
  assert.equal(saturnOpp.date.slice(0, 10), '2026-10-04');

  // Galilean shadow transit found within 96 hours
  const transit = events.find((e) => e.kind === 'transit');
  assert.ok(transit, 'found Galilean shadow transit');
  assert.ok(transit.daysAway <= 4.1);

  // Planet-Moon conjunction within ~33 days
  const moonConj = events.find((e) => e.id.startsWith('almanac-moon-conj-'));
  assert.ok(moonConj, 'found planet-moon conjunction');
  assert.ok(moonConj.daysAway <= 34);

  // Perseids peak around 2026-08-12/13 (solar longitude 140 deg)
  const meteor = events.find((e) => e.kind === 'meteor');
  assert.ok(meteor, 'found meteor shower peak');
  assert.match(meteor.title, /英仙座流星雨/);
  assert.ok(meteor.date.startsWith('2026-08-12') || meteor.date.startsWith('2026-08-13'), `unexpected Perseids peak ${meteor.date}`);

  // Saturn ring tilt window
  const rings = events.find((e) => e.kind === 'saturn-rings');
  assert.ok(rings, 'found Saturn ring tilt event');
  assert.equal(rings.bodyId, 'saturn');

  assert.equal(formatDaysAway(0.25), '约 6 小时后');
  assert.equal(formatDaysAway(15), '约 15 天后');
});

test('Live Ephemeris Almanac detects 2025-03-23 Saturn ring-plane crossing', () => {
  const events = computeLiveAlmanac(new Date('2025-01-15T00:00:00Z'));
  const crossing = events.find((e) => e.id.startsWith('almanac-saturn-rings-crossing-'));
  assert.ok(crossing, 'expected Saturn ring-plane crossing in March 2025');
  assert.ok(crossing.date.startsWith('2025-03-23'), `expected 2025-03-23, got ${crossing.date}`);
});
