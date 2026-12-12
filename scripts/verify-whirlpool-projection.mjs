// Compare rendered structure, not sky coordinates, distances or photometry.
// Render without the app shell. No request leaves this browser test.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { build } from 'vite';
import { launchBrowser } from './browser-launch.mjs';

const width = 1000, height = 694; // Exact quarter-width heic0506a publication grid.
const result = await build({
  configFile: false, logLevel: 'error',
  build: { write: false, lib: {
    entry: resolve('whirlpool-galaxy/src/flight-renderer.ts'), formats: ['iife'], name: 'spatial',
  } },
});
const bundle = (Array.isArray(result) ? result[0] : result).output[0];
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/') return route.fulfill({
      contentType: 'text/html',
      body: '<style>body{margin:0;background:#000}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>',
    });
    if (!/^\/whirlpool-galaxy\/(field|continuum)\.webp$/.test(url.pathname)) return route.abort();
    return route.fulfill({ path: resolve('public' + url.pathname), contentType: 'image/webp' });
  });
  await page.goto('http://m51.invalid/');
  await page.addScriptTag({ content: bundle.code });
  await page.evaluate(async () => {
    const guide = await spatial.loadGuide();
    const renderer = spatial.createRenderer(document.querySelector('canvas'), guide);
    guide.close();
    // Same image-plane extent and handedness as the observation: +X right,
    // +Z down. At this distance the companion depth shifts its peak <0.3 px.
    const distance = 512;
    renderer.render({
      eye: [1.4448, distance, .1296], right: [1, 0, 0], up: [0, 0, -1],
      forward: [0, -1, 0], fov: 4.4416 / distance, aspect: innerWidth / innerHeight,
    }, innerWidth, innerHeight);
  });
  const render = await page.screenshot();
  const source = await sharp('public/whirlpool-galaxy/overview.webp').resize(width, height).png().toBuffer();
  const smooth = buffer => sharp(buffer).removeAlpha().blur(5).raw().toBuffer();
  const [reference, candidate] = await Promise.all([smooth(source), smooth(render)]);
  const luma = (pixels, k) => .2126 * pixels[k] + .7152 * pixels[k + 1] + .0722 * pixels[k + 2];
  const regions = [
    { name: 'M51', x: 0, z: 0, radius: 3.6 },
    { name: 'NGC 5195', x: 5.7504, z: -1.3376, radius: 1.2 },
  ];
  const out = 'test-results/whirlpool-projection';
  await mkdir(out, { recursive: true });
  await writeFile(out + '/registered.png', render);
  await writeFile(out + '/reference.png', source);
  for (const region of regions) {
    let n = 0, error = 0;
    for (let row = 0; row < height; row++) {
      const z = ((row + .5) / height - .485411) * 8.8832;
      for (let col = 0; col < width; col++) {
        const x = ((col + .5) / width - .387125) * 12.8;
        if (Math.hypot(x - region.x, z - region.z) > region.radius) continue;
        const index = 3 * (row * width + col);
        error += Math.abs(luma(candidate, index) - luma(reference, index));
        n++;
      }
    }
    console.log(region.name, 'smoothed display Y′ MAE:', (error / n).toFixed(2), 'of 255');
    assert.ok(error / n < 24, region.name + ' broad brightness distribution or orientation changed');
  }
} finally { await browser.close(); }
