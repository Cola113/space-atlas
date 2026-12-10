import type { ProbeFlight, ProbeReading } from '../simulation/Probe';

const POINTS = 24;

/** Equatorial emitters consumed by the geodesic shader. Their scene positions
 * are evaluated at the current simulation time, without retarded-time tracing.
 */
export class ProbeOverlay {
  readonly buffer = new Float32Array(POINTS * 4);

  update(flight: ProbeFlight | undefined) {
    if (!flight?.enabled || flight.fade === 0) return 0;
    const put = (i: number, point: ProbeReading, size: number, strength: number) => {
      this.buffer.set([point.radius * Math.cos(point.angle), point.radius * Math.sin(point.angle),
        size, strength * flight.fade / Math.sqrt(Math.max(1, point.redshift))], i * 4);
    };
    const count = Math.min(POINTS, flight.samples.length);
    for (let i = 0; i < count - 1; i++) {
      const sample = flight.samples[Math.floor(i * (flight.samples.length - 1) / (count - 1))];
      put(i, sample, .15, .22 + .24 * i / count);
    }
    put(count - 1, flight.current, .29, 3.5);
    return count;
  }
}
