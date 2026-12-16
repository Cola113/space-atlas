import test from 'node:test';
import assert from 'node:assert/strict';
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

  const labHits = searchPalette(index, '旅行者', 'lab');
  assert.ok(labHits.some(item => item.labId === 'gravity-assist'));

  const librationHits = searchPalette(index, '天平动', 'lab');
  assert.ok(librationHits.some(item => item.labId === 'lunar-libration'));

  const sgrHits = searchPalette(index, '人马座');
  assert.ok(sgrHits.some(item => item.id === 'portal:sgra'));

  const scaleHits = searchPalette(index, '尺度');
  assert.ok(scaleHits.some(item => item.kind === 'scale'));
});
