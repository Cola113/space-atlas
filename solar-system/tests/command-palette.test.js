import test from 'node:test';
import assert from 'node:assert/strict';
import { experiments, observations, momentViews, shotMoments } from '../src/experiment-catalog.js';
import { bodies } from '../src/data.js';
import { landingSites } from '../src/surface/geometry.js';
import { CELESTIAL_MOMENTS } from '../src/celestial-moments.js';
import { scenes } from '../../platform/scenes.js';
import { buildPaletteIndex, searchPalette } from '../src/command-palette-search.js';

test('command palette indexes bodies, regular landing sites, moments, labs and deep-sky tools without leaking 2077 easter egg', () => {
  const index = buildPaletteIndex({ bodies, landingSites, moments: CELESTIAL_MOMENTS, scenes });
  assert.ok(index.length > 160, `expected >160 indexed entries, got ${index.length}`);
  assert.ok(!index.some(item => item.siteId === 'moon-tycho'), '2077 easter egg stays concealed until unlocked');

  const saturnHits = searchPalette(index, '土星');
  assert.equal(saturnHits[0].kind, 'body');
  assert.equal(saturnHits[0].bodyId, 'saturn');

  assert.deepEqual(index.filter(item => item.labId).map(item => item.labId), experiments.map(([id]) => id));
  assert.ok(searchPalette(index, '引力平衡处的太空望远镜', 'lab').some(item => item.labId === 'lagrange-jwst'));
  assert.ok(index.some(item => item.href === '/pillars-of-creation/?mode=trappist1'));
  for (const query of ['凌星','transit','光变']) {
    assert.ok(searchPalette(index, query).some(item => item.id === 'portal:trappist-transit'), query);
  }
  assert.equal(searchPalette(index, '创世之柱')[0].href, '/pillars-of-creation/');
  assert.ok(buildPaletteIndex({ scenes, includeSolar: true }).some(item => item.href === '/solar-system/'));

  const labHits = searchPalette(index, '旅行者', 'lab');
  assert.ok(labHits.some(item => item.labId === 'gravity-assist'));

  const librationHits = searchPalette(index, '天平动', 'lab');
  assert.ok(librationHits.some(item => item.labId === 'lunar-libration'));

  const sgrHits = searchPalette(index, '人马座');
  assert.ok(sgrHits.some(item => item.id === 'portal:sgra'));

  const scaleHits = searchPalette(index, '尺度');
  assert.ok(scaleHits.some(item => item.kind === 'scale'));
});

test('each observation belongs to one catalogue and old names find its current entry', () => {
  const index = buildPaletteIndex({ moments: CELESTIAL_MOMENTS });
  assert.equal(experiments.length, 10);
  assert.equal(momentViews.size, 8);
  assert.equal(shotMoments.size, momentViews.size);
  assert.equal(observations.length, experiments.length + momentViews.size);
  for (const [shot, title] of observations) {
    const moment = shotMoments.get(shot);
    const hits = searchPalette(index, title);
    if (moment) {
      assert.ok(!index.some(item => item.labId === shot), shot);
      assert.ok(hits.some(item => item.momentId === moment), title);
    } else {
      assert.ok(hits.some(item => item.labId === shot), title);
    }
  }
});
