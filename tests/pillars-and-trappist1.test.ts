import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PILLARS_RULER_SPEC, measureDeepSkySpan } from '../platform/deep-sky-ruler';
import { scenes } from '../platform/scenes.js';
import {
  TRAPPIST1_PLANETS,
  TRAPPIST1_STAR,
  ORBIT_PLANET_RADIUS_BOOST,
  ORBIT_STAR_RADIUS_BOOST,
  trappistOrbitStarRadius,
  trappistOrbitPlanetRadius,
  trappistMaxNeighborAngularDeg,
  trappistOrbitState,
  trappistStarAngularDegFrom,
  twilightGeometry,
} from '../pillars-of-creation/src/trappist1';
import { AU_KM, EARTH_RADIUS_KM } from '../pillars-of-creation/src/astronomical-units';

test('each destination reuses the same distinct badge in its page and navigation', () => {
  assert.equal(new Set(scenes.map(s=>s.icon)).size, scenes.length);
  for (const scene of scenes) {
    const icon = readFileSync(new URL('../public'+scene.icon, import.meta.url), 'utf8');
    assert.ok(icon.includes('viewBox="0 0 96 96"') && icon.includes(scene.name));
    const page = readFileSync(new URL('..'+scene.path+'index.html', import.meta.url), 'utf8');
    assert.ok(page.includes('href="'+scene.icon+'"'));
  }
});

test('STScI model contains four separate clouds along the depth axis and no pedestal', () => {
  const url = new URL('../public/pillars-of-creation/volume.json', import.meta.url);
  const { output } = JSON.parse(readFileSync(url,'utf8'));
  const packed = readFileSync(new URL(output.file,url));
  assert.equal(packed.length, output.bytes);
  assert.equal(createHash('sha256').update(packed).digest('hex'), output.sha256);
  const data = gunzipSync(packed);
  assert.equal(data.length, 320*192*192);
  for (const [z, expected] of [[36,true],[72,false],[100,true],[128,false],[155,true],[235,false],[285,true]]) {
    const slice = data.subarray(192*192*z,192*192*(z+1));
    assert.equal(slice.some(v=>v>128),expected,'depth slice '+z);
    assert.ok(slice.subarray(0,192*12).every(v=>v<128));
  }
});

test('fixed synchronous-e site sees the fitted eccentric-orbit libration and star-distance change', () => {
  const first = twilightGeometry(0), next = twilightGeometry(1.35);
  assert.ok(Math.abs(first.altitude-next.altitude)<1e-5);
  assert.ok(first.altitude*180/Math.PI>3.9 && first.altitude*180/Math.PI<4);
  assert.ok(Math.abs(first.starAzimuth)<1e-12);
  assert.ok(Math.abs(next.starAzimuth)>1e-3&&Math.abs(next.starAzimuth)<.02,'eccentricity creates a small optical libration at a fixed site');
  assert.ok(Math.abs(twilightGeometry(TRAPPIST1_PLANETS[3].periodDays).starAzimuth)<1e-12,'the star returns to the initial meridian after one orbit');
  assert.ok(Math.atan(first.starRadius)*360/Math.PI>2.0 && Math.atan(first.starRadius)*360/Math.PI<2.35);
  const e=TRAPPIST1_PLANETS[3],latitude=86*Math.PI/180,bodyRadius=e.radiusEarth*EARTH_RADIUS_KM/AU_KM;
  const reference=trappistOrbitState(e,0);
  for(const [days,view] of [[0,first],[1.35,next]] as const) {
    const state=trappistOrbitState(e,days),meanAdvance=state.meanAnomalyRad-reference.meanAnomalyRad;
    const raw=state.trueAnomalyRad-reference.trueAnomalyRad-meanAdvance;
    const libration=Math.atan2(Math.sin(raw),Math.cos(raw));
    const radius=state.radiusAu;
    const distance=Math.hypot(radius*Math.cos(libration)-bodyRadius*Math.cos(latitude),radius*Math.sin(libration),bodyRadius*Math.sin(latitude));
    const expected=Math.tan(Math.asin(TRAPPIST1_STAR.radiusKm/AU_KM/distance));
    assert.ok(Math.abs(view.starRadius-expected)<1e-14,'star angular radius follows the current eccentric orbit');
  }
  assert.notDeepEqual(first.neighbors,next.neighbors);
  for (const n of first.neighbors) {
    assert.notEqual(n.p.id,'e');
    assert.ok(n.depth>0 && n.radius>0 && n.degrees<=trappistMaxNeighborAngularDeg('e',n.p.id));
  }
});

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

test('TRAPPIST-1 orbit view discloses stellar scale and preserves planetary radius ratios', () => {
  const starPixelRadius = 24;
  const outerOrbitPixelRadius=1000;
  assert.equal(trappistOrbitStarRadius(outerOrbitPixelRadius),
    outerOrbitPixelRadius*(TRAPPIST1_STAR.radiusKm/AU_KM)/TRAPPIST1_PLANETS[6].semiMajorAu*ORBIT_STAR_RADIUS_BOOST);
  for (const planet of TRAPPIST1_PLANETS) {
    const displayedRatio = starPixelRadius / trappistOrbitPlanetRadius(starPixelRadius, planet.radiusEarth);
    const physicalRatio = TRAPPIST1_STAR.radiusKm / (planet.radiusEarth * 6378.1);
    assert.ok(Math.abs(displayedRatio / physicalRatio - 1 / ORBIT_PLANET_RADIUS_BOOST) < 1e-9,
      `${planet.name} radius ratio should reflect the shared ${ORBIT_PLANET_RADIUS_BOOST}x display boost`);
  }
});
