import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import sharp from 'sharp';
import { ASPECT, LANDMARKS } from '../whirlpool-galaxy/src/view.ts';

const base = new URL('../public/whirlpool-galaxy/', import.meta.url);
const asset = (name: string) => readFileSync(new URL(name, base));
const { sources, license, files, landmarks, alignment } = JSON.parse(asset('sources.json').toString('utf8'));

test('M51 uses credited ESA/Hubble products and the documented local derivatives', async () => {
  assert.equal(license.name, 'CC BY 4.0');
  assert.equal(license.url, 'https://creativecommons.org/licenses/by/4.0/');
  assert.equal(license.terms, 'https://esahubble.org/public/copyright/');
  for (const [name, id] of Object.entries({
    'overview-preview.webp': 'heic0506a',
    'overview.webp': 'heic0506a',
    'detail-optical.webp': 'opo1103c',
    'detail-dust.webp': 'opo1103b',
  })) {
    const source = sources[id];
    const file = files[name];
    assert.equal(source.license, license.name);
    assert.equal(source.page, 'https://esahubble.org/images/' + id + '/');
    const folder = id === 'heic0506a' ? 'publicationjpg' : 'large';
    assert.equal(source.url, 'https://cdn.esahubble.org/archives/images/' + folder + '/' + id + '.jpg');
    assert.match(source.credit, id === 'opo1103b' ? /Regan.*Whitmore.*Chandar/ : /Beckwith.*Hubble Heritage Team/);
    assert.match(source.sha256, /^[a-f0-9]{64}$/);
    const data = asset(name);
    const decoded = await sharp(data).metadata();
    assert.equal(file.source, id);
    assert.equal(file.bytes, data.length);
    assert.equal(file.sha256, createHash('sha256').update(data).digest('hex'), name);
    assert.equal(decoded.format, 'webp');
    assert.deepEqual([decoded.width, decoded.height], [file.width, file.height]);
    assert.ok(file.width <= source.width && file.height <= source.height, 'Avoid upscaling ' + name);
  }
  const preview = files['overview-preview.webp'];
  assert.ok(preview.bytes < 300 * 1024, 'The first frame should use a lightweight preview');
  assert.ok(Math.abs(preview.width / ASPECT - preview.height) <= 0.5);
});

test('M51 overview anchors keep the sampled regions on the correct features', async () => {
  const { data, info } = await sharp(asset('overview.webp')).raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width / info.height, ASPECT);
  assert.deepEqual(Object.keys(landmarks).sort(), Object.keys(LANDMARKS).sort());
  for (const [id, pin] of Object.entries(LANDMARKS)) {
    const { pixel: [x, y], sampleWidth, x: u, y: v } = landmarks[id];
    assert.deepEqual([pin.x, pin.y], [u, v]);
    assert.equal(Math.floor(u * info.width), x);
    assert.equal(Math.floor(v * info.height), y);
    // Broad tolerances: check visual regions, not individual stars or physical flux.
    const r = Math.floor(sampleWidth / 2);
    assert.ok(r > 0 && x >= r && y >= r && x + r < info.width && y + r < info.height);
    const rgb = [0, 0, 0];
    for (let j = y - r; j <= y + r; j++) {
      for (let i = x - r; i <= x + r; i++) {
        const start = (j * info.width + i) * info.channels;
        for (let c = 0; c < 3; c++) rgb[c] += data[start + c];
      }
    }
    const [red, green, blue] = rgb.map(value => value / (2 * r + 1) ** 2);
    if (id === 'formation') assert.ok(red > green + 40 && red > blue + 40);
    if (id === 'dust') assert.ok(Math.max(red, green, blue) < 150);
    if (id === 'core' || id === 'companion') assert.ok(red > 210 && green > 190 && red > blue);
  }
});

test('M51 comparison shares one cropped grid and has subpixel regional residuals', () => {
  const [width, height] = alignment.grid;
  assert.deepEqual([alignment.fixed, alignment.moving], ['detail-optical.webp', 'detail-dust.webp']);
  for (const name of [alignment.fixed, alignment.moving]) {
    const file = files[name];
    assert.deepEqual([file.width, file.height], alignment.grid);
    const { width: w, height: h } = sources[file.source];
    const [originalWidth, originalHeight] = file.rotatedSize ?? [w, h];
    const [x, y, cropW, cropH] = file.cropXYWH;
    assert.ok(x >= 0 && y >= 0 && x + cropW <= originalWidth && y + cropH <= originalHeight);
    assert.ok(Math.abs(cropH * width / cropW - height) <= 0.5);
  }
  // These offsets were measured on the hash-checked WebPs, not on the overview.
  const samples: number[][] = alignment.samples;
  const accepted = samples.filter(row => row[4] >= alignment.minimumPeakScore);
  assert.equal(accepted.length, alignment.accepted);
  assert.ok(accepted.length >= 16);
  assert.equal(new Set(accepted.map(([x, y]) => [x > width / 2, y > height / 2].join())).size, 4);
  const errors = accepted.map(([, , dx, dy]) => Math.hypot(dx, dy));
  const rms = Math.sqrt(errors.reduce((sum, error) => sum + error ** 2, 0) / errors.length);
  const max = Math.max(...errors);
  assert.ok(rms < 0.5 && Math.abs(rms - alignment.rmsPixels) < 0.0001);
  assert.ok(max < 1 && Math.abs(max - alignment.maxPixels) < 0.0001);
});
