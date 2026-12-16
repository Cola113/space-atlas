import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { launchBrowser } from './browser-launch.mjs';

// A real worker on a disposable origin. Serve two distinct deployment prefixes
// and then replace an unversioned response without changing its URL.
const sw = await readFile(new URL('../public/sw.js',import.meta.url));
let version = 'first';
const server = createServer((req,res) => {
  if (req.url === '/sw.js') {
    res.writeHead(200,{'Content-Type':'application/javascript'}).end(sw);
  } else if (req.url === '/') {
    res.writeHead(200,{'Content-Type':'text/html'}).end('<title>Cache test</title>');
  } else {
    res.writeHead(200,{'Cache-Control':'max-age=3600'}).end(version);
  }
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.evaluate(async () => {
    await caches.open('unrelated');
    await caches.open('space-atlas-ephemeris-v20261216');
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const load = path => page.evaluate(async url => (await fetch(url)).text(),path);
  const plain = '/ephemeris/saturn/2026.bin';
  const prefix = '/__atlas/' + 'a'.repeat(40);
  const first = prefix + plain, second = '/__atlas/' + 'b'.repeat(40) + plain;
  assert.equal(await load(plain),'first');
  assert.equal(await load(first),'first');
  version = 'second';
  assert.equal(await load(plain),'second');
  assert.equal(await load(first),'first');
  assert.equal(await load(second),'second');
  await page.context().setOffline(true);
  assert.equal(await load(plain),'second');
  await page.context().setOffline(false);
  await page.evaluate(async prefix => {
    for (let n = 1900; n < 1982; n++) await fetch(prefix + '/ephemeris/saturn/' + n + '.bin');
    await fetch('/api/clouds');
    await fetch('/deploy-revision.txt');
  },prefix);
  const report = await page.evaluate(async () => {
    const names = await caches.keys();
    const cache = await caches.open(names.find(n=>n.startsWith('space-atlas-ephemeris-')));
    const paths = (await cache.keys()).map(r=>new URL(r.url).pathname);
    return {names,paths};
  });
  assert.ok(report.names.includes('unrelated'));
  assert.ok(!report.names.includes('space-atlas-ephemeris-v20261216'));
  assert.equal(report.paths.length,80);
  assert.ok(report.paths.every(p=>p.startsWith(prefix + '/ephemeris/')));
  assert.ok(report.paths.at(-1).endsWith('/1981.bin'));
  console.log('PASS: pinned releases, unversioned refresh, offline fallback, cleanup and 80-entry limit');
} finally {
  await browser.close();
  server.close();
}
