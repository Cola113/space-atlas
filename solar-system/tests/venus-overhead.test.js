import assert from 'node:assert/strict';
import test from 'node:test';
import { AU_KM } from '../src/physics/definitions.js';
import { dayNumber, VENUS_END, venusAt } from '../src/sky-lab/planets.js';
import { overhead } from '../src/sky-lab/venus-view.js';

test('The moving overhead camera preserves AU scale and the order of the sky views', () => {
  const series = Array.from({ length: VENUS_END + 1 }, (_, day) => overhead(day));
  const crossing = [];
  for (const [i, point] of series.entries()) {
    const { x, y, distance } = point;
    const r = Math.hypot(x, y);
    assert.ok(distance > .98 && distance < 1.02);
    assert.ok(r > .71 && r < .735);
    // Projecting onto the ecliptic can only shorten the sightline.
    const observer = venusAt(i);
    const projected = Math.hypot(x, distance - y);
    assert.ok(projected <= observer.distanceKm / AU_KM + 1e-12);
    assert.ok(projected > .98 * observer.distanceKm / AU_KM);
    const illumination = (1 + (r*r - y*distance)/(r*projected))/2;
    assert.ok(Math.abs(illumination - observer.fraction) < .012);
    if (!i) continue;
    const last = series[i - 1];
    assert.ok(x * last.y - last.x * y > 0, 'Venus should not reverse relative to Earth');
    if (x > 0 && last.x <= 0) crossing.push(i);
  }
  assert.deepEqual(crossing, [dayNumber('2025-03-24')]);
});

test('Apparent alignment is not a transit: the full 3D view still shows a crescent', () => {
  const day = dayNumber('2025-03-23');
  const spot = overhead(day);
  const photo = venusAt(day);
  assert.ok(Math.abs(spot.x) < .001);
  assert.ok(spot.y > 0 && spot.y < spot.distance);
  assert.ok(photo.elongation > 8 && photo.fraction > .01);
});
