import { Vector3, type PerspectiveCamera } from 'three';
import { kerrRadii, sphericalPhoton } from '../simulation/kerr';

type Radii = ReturnType<typeof kerrRadii>;

export class ScienceOverlay {
  private host?: HTMLDivElement;

  mount() {
    const host = document.createElement('div');
    host.className = 'science-overlay';
    host.hidden = true;
    host.innerHTML = `<svg preserveAspectRatio="none" viewBox="0 0 1000 1000" role="img"
      aria-label="阴影临界线与参考轨道"><path class="guide-horizon"/><path class="guide-isco"/><path class="guide-shadow"/></svg>
      <div class="guide-legend"><span class="guide-horizon">视界赤道</span><span class="guide-isco">顺行 ISCO</span>
      <span class="guide-shadow">真空临界线</span><span id="guide-spin"></span></div>`;
    document.getElementById('interface')!.prepend(host);
    this.host = host;
  }

  update(camera: PerspectiveCamera, radii: Radii, spin: number, enabled: boolean) {
    if (!this.host) return;
    this.host.hidden = !enabled;
    if (!enabled) return;
    const r = camera.position.length() * 2;
    const er = camera.position.clone().normalize();
    const longitude = Math.atan2(er.z, er.x), mu = er.y;
    const sin = Math.max(1e-5, Math.sqrt(1 - mu * mu));
    const ephi = new Vector3(-Math.sin(longitude), 0, Math.cos(longitude));
    const etheta = new Vector3(mu * Math.cos(longitude), -sin, mu * Math.sin(longitude));
    const sigma = r * r + spin * spin * mu * mu, delta = r * r - 2 * r + spin * spin;
    const area = (r * r + spin * spin) ** 2 - spin * spin * delta * sin * sin;
    const lapse = Math.sqrt(sigma * delta / area), omega = 2 * spin * r / area;
    const phiScale = Math.sqrt(area / sigma) * sin;
    const write = (name: string, points: Vector3[]) => {
      const path = points.map(p => {
        const q = p.project(camera);
        return `${(500 * (1 + q.x)).toFixed(2)} ${(500 * (1 - q.y)).toFixed(2)}`;
      });
      this.host!.querySelector(`path.guide-${name}`)!.setAttribute('d', path.length ? `M${path.join('L')}Z` : '');
    };
    const circle = (radius: number) => Array.from({ length: 100 }, (_, i) => {
      const angle = i / 100 * 2 * Math.PI;
      return new Vector3(radius * Math.cos(angle), 0, radius * Math.sin(angle));
    });
    write('horizon', circle(radii.horizon));
    write('isco', circle(radii.isco));
    const direction = (az: number, polar: number) => camera.position.clone()
      .addScaledVector(er, -Math.sqrt(Math.max(0, 1 - az * az - polar * polar)))
      .addScaledVector(ephi, az).addScaledVector(etheta, polar);
    const shadow: Vector3[] = [], reverse: Vector3[] = [];
    if (spin < .0001) {
      const cone = 3 * Math.sqrt(3) * lapse / r;
      for (let i = 0; i < 200; i++) {
        const angle = i / 200 * 2 * Math.PI;
        shadow.push(direction(cone * Math.cos(angle), cone * Math.sin(angle)));
      }
    } else {
      for (let i = 0; i <= 500; i++) {
        const photonRadius = 2 * (radii.prograde + (radii.retrograde - radii.prograde) * i / 500);
        const { xi, eta } = sphericalPhoton(spin, photonRadius);
        const theta = eta + mu * mu * (spin * spin - (xi / sin) ** 2);
        if (theta < -1e-7) continue;
        const energy = lapse / (1 - omega * xi);
        const nphi = -xi * energy / phiScale, ntheta = Math.sqrt(Math.max(0, theta) / sigma) * energy;
        shadow.push(direction(nphi, ntheta));
        reverse.push(direction(nphi, -ntheta));
      }
    }
    write('shadow', shadow.concat(reverse.reverse()));
    this.host.querySelector('#guide-spin')!.textContent = spin > 0 ? '↻ 顺行拖拽（北极俯视）' : 'a* = 0';
  }
}
