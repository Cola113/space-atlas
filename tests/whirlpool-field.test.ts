import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import sharp from 'sharp';
import { COMPANION, createField, ORIGIN, STAR_COUNT, WORLD_HEIGHT, WORLD_WIDTH } from '../whirlpool-galaxy/src/flight-field.ts';
import { LANDMARKS } from '../whirlpool-galaxy/src/view.ts';

const path = new URL('../public/whirlpool-galaxy/', import.meta.url);
const guide = readFileSync(new URL('field.webp', path));
const { data, info } = await sharp(guide).raw().toBuffer({ resolveWithObject: true });
const { width, height } = info;
const { landmarks, files } = JSON.parse(readFileSync(new URL('sources.json', path), 'utf8'));

// Compare neighbourhoods, not one isolated pixel, at independently recorded
// landmarks on the publication image. Channels are not display colours.
function sample({ x, y }: { x: number; y: number }) {
  const values = [0, 0, 0, 0];
  for (let dy = -5; dy <= 5; dy++) {
    for (let dx = -5; dx <= 5; dx++) {
      const k = 4 * (Math.round(x * width) + dx + (Math.round(y * height) + dy) * width);
      for (let i = 0; i < 4; i++) values[i] += data[k + i] / 121;
    }
  }
  return values;
}

test('M51 guides retain independent dust, H II and blue cluster concentrations at the Hubble landmarks', () => {
  assert.ok(guide.length < 1.3 * 1024 * 1024);
  const file = files['field.webp'];
  assert.equal(file.source, 'heic0506a');
  assert.equal(file.bytes, guide.length);
  assert.equal(file.sha256, createHash('sha256').update(guide).digest('hex'));
  assert.equal(info.channels, 4);
  assert.ok(Math.abs(height - width * WORLD_HEIGHT / WORLD_WIDTH) < 1);
  const dust = sample(landmarks.dust);
  const knots = sample(landmarks.formation);
  const young = sample({ x: 1910.5 / 4000, y: 480.5 / 2776 }); // Blue knot on the upper arm.
  assert.ok(dust[1] > 190 && dust[0] < 60 && dust[2] < 10);
  assert.ok(knots[2] > 145 && knots[3] < 160);
  assert.ok(young[0] > 195 && young[3] > 195 && young[2] < 10);
  assert.ok(sample(landmarks.companion)[0] < 16, 'No second copy of analytic nucleus in arm guide');
  assert.ok(Math.abs((LANDMARKS.companion.x - ORIGIN[0]) * WORLD_WIDTH - COMPANION[0]) < .001);
  assert.ok(Math.abs((LANDMARKS.companion.y - ORIGIN[1]) * WORLD_HEIGHT - COMPANION[2]) < .001);
});

test('M51 extended starlight is a coarse single-channel guide for both volumes', async () => {
  const bytes = readFileSync(new URL('continuum.webp', path));
  const file = files['continuum.webp'];
  assert.equal(file.source, 'heic0506a');
  assert.equal(file.bytes, bytes.length);
  assert.equal(file.sha256, createHash('sha256').update(bytes).digest('hex'));
  const { data, info: { width, height } } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([width, height], [400, 278]);
  for (let i = 0; i < data.length; i += 3) {
    assert.ok(data[i] === data[i + 1] && data[i] === data[i + 2], 'Not an RGB colour map');
  }
  const at = (x: number, y: number) => data[3 * (Math.floor(x * width) + Math.floor(y * height) * width)];
  assert.ok(at(ORIGIN[0], ORIGIN[1]) > 220);
  assert.ok(at(LANDMARKS.companion.x, LANDMARKS.companion.y) > 220);
  assert.ok(at(.86, .31) > at(.9, .84) + 60);
});

test('M51 low and high detail share samples on both sides of the disk and in the companion volume', () => {
  const { stars } = createField(data, width, height);
  assert.equal(stars.length, STAR_COUNT * 7);
  assert.ok(stars.every(Number.isFinite));
  const low = createField(data, width, height, Math.round(.29 * STAR_COUNT));
  assert.deepEqual(low.stars, stars.subarray(0, low.stars.length));
  let front = 0, behind = 0, companion = 0, main = 0;
  for (let i = 0; i < Math.floor(.29 * STAR_COUNT); i++) {
    const x = stars[i * 7], y = stars[i * 7 + 1], z = stars[i * 7 + 2];
    if (Math.abs(y) > 1) continue;
    if (Math.hypot(x, z) < .5) main++;
    if (Math.hypot(x - COMPANION[0], y - COMPANION[1], z - COMPANION[2]) < .5) companion++;
    if (Math.hypot(x - 1.232, z - .7072) < .4) {
      if (y > .05) front++;
      if (y < -.05) behind++;
    }
  }
  assert.ok(front > 28 && behind > 28);
  assert.ok(companion > 250 && main > 1000);
  assert.throws(() => createField(new Uint8Array(16), 2, 2), /Empty M51 field/);
});
