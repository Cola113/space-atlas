// Maintainer-only refresh, never run in the browser. Accept an archived GSFC
// page as an optional argument to reproduce the snapshot without a network call.
// Eclipse Predictions by Fred Espenak, NASA's GSFC
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

const source = 'https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html';
async function readPage() {
  if (process.argv[2]) return readFile(process.argv[2], 'utf8');
  const response = await fetch(source, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('GSFC path HTTP ' + response.status);
  return response.text();
}

// Store signed tenths of an arcminute, preserving the table's native precision.
function angle(degrees, minutes, axis) {
  const hemisphere = minutes.slice(-1);
  assert.ok(axis.includes(hemisphere));
  const fraction = Number(minutes.slice(0, -1));
  assert.ok(fraction >= 0 && fraction < 60);
  const value = Number(degrees) * 600 + Math.round(10 * fraction);
  assert.ok(value >= 0 && value <= (axis === 'NS' ? 90 : 180) * 600);
  return 'SW'.includes(hemisphere) ? -value : value;
}

const lines = (await readPage()).split(/\r?\n/).filter(s => /^\s*\d\d:\d\d\s+/.test(s));
assert.equal(lines.length, 102);
const rows = lines.map((line, index) => {
  const parts = line.trim().split(/\s+/);
  const time = parts.shift();
  const [hh, mm] = time.split(':').map(Number);
  assert.equal(hh * 60 + mm, 506 + index * 2);
  const position = () => {
    if (parts[0] === '-' && parts[1] === '-') { parts.splice(0, 2); return null; }
    return [angle(parts.shift(), parts.shift(), 'NS'), angle(parts.shift(), parts.shift(), 'EW')];
  };
  // NASA columns: northern limit, southern limit, central line, diameter
  // ratio, Sun altitude, azimuth, width and duration on the central line.
  const north = position(), south = position(), center = position();
  assert.ok(south && center && Boolean(north) === (time !== '11:48'));
  assert.equal(parts.length, 5);
  const width = Number(parts[3]);
  const duration = /^(\d\d)m(\d\d\.\d)s$/.exec(parts[4]);
  assert.ok(width > 0 && duration);
  const seconds = Number(duration[1]) * 60 + Number(duration[2]);
  return { time, north, center, south, width, seconds };
});
const data = {
  source, credit: "Eclipse Predictions by Fred Espenak, NASA's GSFC",
  date: '2027-08-02', scale: 'UT', deltaT: 71.7,
  coordinates: 'WGS84 [latitude, longitude], signed tenths of arcminute (N+, E+)',
  units: 'width: km; seconds: central duration',
};
const json = JSON.stringify(data, null, 2).slice(0, -2)
  + ',\n  "samples": [\n    ' + rows.map(row => JSON.stringify(row)).join(',\n    ') + '\n  ]\n}\n';
await writeFile(new URL('../solar-system/src/eclipse-2027/path.json', import.meta.url), json);
console.log('Wrote ' + rows.length + ' GSFC samples.');
