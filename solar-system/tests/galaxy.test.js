import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildGalaxyCatalog, searchGalaxy, toGalactic, formatLy } from '../src/galaxy-catalog.js';

const data = JSON.parse(await readFile(new URL('../../public/solar-system/sky/hyg-neighborhood.json', import.meta.url)));
const targets = buildGalaxyCatalog(data.stars);

test('HYG subset retains finite positive distances, source and IDs', () => {
  assert.equal(data.stars.length,5602);
  assert.equal(data.epoch,'J2000.0');
  assert.equal(data.sourceSha256,'d9f69fd86bbf90a4e4d52b4c5c53eacfa6dfc0bfdef85bfd94f095e0bebe4ebd');
  assert.equal(new Set(targets.map(t => t.id)).size, targets.length);
  for (const t of targets.slice(1)) assert.ok(Number.isFinite(t.pos.length()) && t.pos.length() > 0);
  assert.ok(data.stars.every(row => row[5] <= 600));
});

test('galactic reference axes, projected Sgr A* and HYG star separations', () => {
  const deg = Math.PI / 180;
  assert.ok(toGalactic(192.85948*deg,27.12825*deg,1).y > .999999);
  assert.ok(toGalactic(318.0044*deg,48.3296*deg,1).z < -.999999);
  const center = searchGalaxy(targets,'Sgr A*')[0];
  assert.ok(Math.abs(center.pos.x - 26673) < 1);
  const sirius = searchGalaxy(targets,'天狼星')[0];
  const vega = searchGalaxy(targets,'hip91262')[0];
  assert.equal(vega.name,'织女星');
  assert.equal(searchGalaxy(targets,'Sirius')[0],sirius);
  assert.equal(searchGalaxy(targets,'HYG 32263')[0],sirius);
  assert.equal(searchGalaxy(targets,'trappist1')[0].href,'/pillars-of-creation/?mode=trappist1');
  assert.equal(formatLy(sirius.pos.length()),'8.6 光年');
  assert.ok(Math.abs(sirius.pos.distanceTo(vega.pos)-33.17)<.01);
  assert.equal(searchGalaxy(targets,'猎户支臂').length,0);
});
