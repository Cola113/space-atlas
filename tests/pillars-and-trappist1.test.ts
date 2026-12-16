import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PILLARS_RULER_SPEC, measureDeepSkySpan } from '../platform/deep-sky-ruler';
import { scenes } from '../platform/scenes.js';
import {
  TRAPPIST1_PLANETS,
  TRAPPIST1_STAR,
  trappistMaxNeighborAngularDeg,
  trappistStarAngularDegFrom,
} from '../pillars-of-creation/src/trappist1';

test('M16 Pillars of Creation assets verify SHA-256 hashes and sub-pixel Hubble/JWST registration', () => {
  assert.equal(scenes[0].id, 'solar-system');
  assert.ok(scenes.some((s) => s.id === 'pillars-of-creation' && s.path === '/pillars-of-creation/'));

  const manifestUrl = new URL('../public/pillars-of-creation/source.json', import.meta.url);
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'));
  assert.ok(manifest.registration.rmsPixels < 1.0, `RMS ${manifest.registration.rmsPixels} exceeded 1 px`);
  assert.equal(manifest.registration.coverageHubble, 1);
  assert.equal(manifest.registration.coverageWebb, 1);
  assert.ok(manifest.registration.anchorCount >= 15);

  for (const [name, meta] of Object.entries<any>(manifest.outputs)) {
    const buf = readFileSync(new URL(`../public/pillars-of-creation/${name}`, import.meta.url));
    const hash = createHash('sha256').update(buf).digest('hex');
    assert.equal(hash, meta.sha256, `hash mismatch for ${name}`);
    assert.equal(buf.length, meta.bytes, `byte length mismatch for ${name}`);
  }

  // Ruler across full aligned 2.28' frame at ~6,500 ly gives ~4.3 ly
  const fullSpan = measureDeepSkySpan(PILLARS_RULER_SPEC, [0, 0.5], [1, 0.5]);
  assert.ok(Math.abs(fullSpan.arcmin - 2.28) < 1e-6);
  assert.ok(fullSpan.lightYears > 4.1 && fullSpan.lightYears < 4.5, `unexpected M16 span ${fullSpan.lightYears} ly`);
});

test('TRAPPIST-1 system obeys Agol et al. (2021) Keplerian scaling and exact sky angular diameters', () => {
  assert.equal(TRAPPIST1_PLANETS.length, 7);
  for (let i = 0; i < TRAPPIST1_PLANETS.length; i++) {
    const p = TRAPPIST1_PLANETS[i];
    if (i > 0) {
      assert.ok(p.semiMajorAu > TRAPPIST1_PLANETS[i - 1].semiMajorAu);
      assert.ok(p.periodDays > TRAPPIST1_PLANETS[i - 1].periodDays);
    }
    // Kepler's 3rd Law: (P_yr)^2 / (a_AU)^3 ≈ 1 / M_star_solar
    const pYr = p.periodDays / 365.25;
    const impliedMass = (p.semiMajorAu ** 3) / (pYr ** 2);
    assert.ok(
      Math.abs(impliedMass - TRAPPIST1_STAR.massSolar) / TRAPPIST1_STAR.massSolar < 0.025,
      `Kepler 3rd law drift for ${p.name}: implied M=${impliedMass.toFixed(4)} vs ${TRAPPIST1_STAR.massSolar}`,
    );
  }

  // From TRAPPIST-1e, the red dwarf host star spans ~2.17 deg (~4x Earth's Sun)
  const starDeg = trappistStarAngularDegFrom('e');
  assert.ok(starDeg > 2.0 && starDeg < 2.35, `unexpected star angular diameter from 1e: ${starDeg}°`);

  // From TRAPPIST-1e, neighbors 1d and 1f at closest approach exceed Earth's Full Moon (0.518 deg)
  const dMax = trappistMaxNeighborAngularDeg('e', 'd');
  const fMax = trappistMaxNeighborAngularDeg('e', 'f');
  assert.ok(dMax > 0.55 && dMax < 0.85, `unexpected 1d max size from 1e: ${dMax}°`);
  assert.ok(fMax > 0.55 && fMax < 0.85, `unexpected 1f max size from 1e: ${fMax}°`);
});
