import { Vector2, Vector3, Vector4, type DataTexture } from 'three';
import { scoutSurface } from './Scout';
import { packScout } from './ScoutBVH';
import type { ProbeFlight, ProbeReading } from '../simulation/Probe';

const POINTS = 24;

/** Equatorial emitters consumed by the geodesic shader. Their scene positions
 * are evaluated at the current simulation time, without retarded-time tracing.
 */
export class ProbeOverlay {
  readonly buffer = new Float32Array(POINTS * 4);

  readonly scout = new Vector4();
  readonly centre = new Vector3();
  readonly band = new Vector2();
  private tree?: DataTexture;

  get geometryData() {
    if (!this.tree) {
      this.tree = packScout(scoutSurface());
    }
    return this.tree;
  }

  dispose() { this.tree?.dispose(); this.tree = undefined; }

  update(flight: ProbeFlight | undefined) {
    if (!flight?.enabled || flight.fade === 0) return 0;
    const put = (i: number, point: ProbeReading, size: number, strength: number) => {
      this.buffer.set([point.radius * Math.cos(point.angle), point.radius * Math.sin(point.angle),
        size, strength * flight.fade / Math.sqrt(Math.max(1, point.redshift))], i * 4);
    };
    // Keep the fading path separate from the receiver. Otherwise an
    // opaque blue stroke remains long after the lamp itself has gone dark.
    const tail = Math.min(1, (flight.current.radius - flight.radii.horizon) * 3);
    const count = Math.min(POINTS, flight.samples.length);
    for (let i = 0; i < count - 1; i++) {
      const sample = flight.samples[Math.floor(i * (flight.samples.length - 1) / (count - 1))];
      put(i, sample, .118, (.08 + .19 * i / count) * tail);
    }
    const { radius, angle, redshift } = flight.current;
    // Use the measured change of position, not a constant decorative spin.
    // Before the first sample point inward, or prograde for circular flight.
    const prev = flight.samples[Math.max(0, flight.samples.length - 2)];
    const x = radius * Math.cos(angle) - prev.radius * Math.cos(prev.angle);
    const z = radius * Math.sin(angle) - prev.radius * Math.sin(prev.angle);
    const length = Math.hypot(x, z);
    const heading = length > 1e-7 ? Math.atan2(z, x) :
      angle + (flight.preset === 'radial' ? Math.PI : Math.PI / 2);
    // This is a diagrammatic marker, not a ship of radius 1 Rₛ. Shrink
    // before the boundary: its enlarged outline must not straddle the horizon.
    const retarded = flight.clockMode === 'retarded';
    const gap = Math.max(0, radius - flight.radii.horizon);
    const size = Math.min(.98, Math.max(retarded ? .06 : 0, .54 * gap));
    this.centre.set(radius * Math.cos(angle), 0, radius * Math.sin(angle));
    this.band.set(1 / (radius + 1.27 * size), 1 / Math.max(1e-4, radius - 1.27 * size));
    const signal = retarded
      ? Math.min(1, Math.max(redshift < 160 ? 0.045 : 0, 1.45 / Math.pow(Math.max(1, redshift), 0.72)))
      : Math.min(1, 1.26 / redshift);
    this.scout.set(Math.cos(heading), Math.sin(heading), size, signal);
    put(count - 1, flight.current, Math.min(.30, size + .01), (retarded ? 4.4 : 3.8) * Math.sqrt(signal));
    return count;
  }
}
