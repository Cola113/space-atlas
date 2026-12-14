import { MathUtils, PerspectiveCamera, Spherical, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export type ViewName = 'overview' | 'edge' | 'disk' | 'top';
export interface CameraPose { radius: number; polar: number; azimuth: number; target: [number, number, number] }
interface Flight {
  from: CameraPose; to: CameraPose; elapsed: number; duration: number;
  resumeCruise?: boolean;
  crop?: { from: [number, number]; to: [number, number] };
}

export const MIN_RADIUS = 7;
export const MAX_POLAR = Math.PI - .08;
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const spherical = new Spherical();
const offset = new Vector3();

export function presetPose(view: ViewName, aspect: number): CameraPose {
  const portrait = aspect < 0.8;
  const distance = portrait ? 50 : 27;
  const presets: Record<ViewName, CameraPose> = {
    overview: { radius: distance, polar: 1.425, azimuth: 0.32, target: [0, 0, 0] },
    edge: { radius: distance * 0.90, polar: 1.495, azimuth: 0.62, target: [0, 0, 0] },
    disk: { radius: portrait ? 23 : 14.5, polar: 1.00, azimuth: 0.84, target: [1.9, 0, 0] },
    top: { radius: portrait ? 48 : 24, polar: 0.20, azimuth: 0.32, target: [0, 0, 0] },
  };
  return presets[view];
}

export class CameraRig {
  readonly camera = new PerspectiveCamera(45, 1, 0.1, 1000);
  readonly controls: OrbitControls;
  cruising = false;
  view: ViewName | 'free' = 'overview';
  private flight: Flight | null = null;
  private probeFramed = false;
  private probeReturn?: { pose: CameraPose; view: ViewName | 'free'; cruise: boolean };
  private cruisePhase = 0;
  private cruiseBase: CameraPose | null = null;
  private zoomDestination: number | null = null;
  private interacted = false;
  private readonly events = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly onChange: () => void) {
    this.camera.aspect = innerWidth / innerHeight;
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.rotateSpeed = 0.48;
    this.controls.zoomSpeed = 0.7;
    this.controls.minDistance = MIN_RADIUS;
    this.controls.maxDistance = 140;
    this.controls.minPolarAngle = 0.08;
    this.controls.maxPolarAngle = MAX_POLAR;
    this.controls.addEventListener('start', this.takeOver);
    this.controls.addEventListener('change', this.onChange);
    this.applyPose(presetPose('overview', this.camera.aspect));
    // Wheel input owns a smooth distance target; touch pinch remains in OrbitControls.
    canvas.addEventListener('wheel', this.wheel, { capture: true, passive: false, signal: this.events.signal });
    canvas.addEventListener('pointerdown', this.pointerDown, { capture: true, signal: this.events.signal });
  }

  private pointerDown = () => { this.interacted = true; this.takeOver(); };

  private wheel = (event: WheelEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    this.interacted = true;
    this.stopFlight();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    this.zoom(Math.exp(MathUtils.clamp(delta, -350, 350) * 0.0011));
  };

  private stopFlight() {
    if (this.flight?.crop) this.applyCrop(...this.flight.crop.to);
    this.probeReturn = undefined;
    this.flight = null;
    this.cruising = false;
    this.cruiseBase = null;
    this.view = 'free';
    this.onChange();
  }

  takeOver = () => { this.stopFlight(); this.zoomDestination = null; };

  pose(): CameraPose {
    offset.copy(this.camera.position).sub(this.controls.target);
    spherical.setFromVector3(offset);
    return { radius: spherical.radius, polar: spherical.phi, azimuth: spherical.theta, target: this.controls.target.toArray() };
  }

  applyPose(pose: CameraPose) {
    this.controls.target.fromArray(pose.target);
    spherical.set(MathUtils.clamp(pose.radius, MIN_RADIUS, 140), MathUtils.clamp(pose.polar, 0.08, MAX_POLAR), pose.azimuth);
    this.camera.position.setFromSpherical(spherical).add(this.controls.target);
    this.enforceRadius();
    this.camera.lookAt(this.controls.target);
    this.camera.updateMatrixWorld();
  }

  private clearInertia() {
    const position = this.camera.position.clone();
    const target = this.controls.target.clone();
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
    this.camera.position.copy(position);
    this.controls.target.copy(target);
  }

  goTo(view: ViewName, immediate = false) {
    this.flyTo(presetPose(view, this.camera.aspect), view, immediate);
  }

  flyTo(destination: CameraPose, view: ViewName | 'free' = 'free', immediate = false) {
    if (!this.probeFramed && this.camera.view?.enabled) this.applyCrop(0,0);
    this.probeReturn = undefined;
    this.clearInertia();
    this.cruising = false;
    this.zoomDestination = null;
    const to = { ...destination };
    const from = this.pose();
    to.azimuth = from.azimuth + MathUtils.euclideanModulo(to.azimuth - from.azimuth + Math.PI, Math.PI * 2) - Math.PI;
    immediate ||= matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.flight = immediate ? null : { from, to, elapsed: 0, duration: view === 'free' ? 1.65 : 2.4 };
    if (immediate) this.applyPose(to);
    this.view = view;
    this.onChange();
  }

  /** Move the optical centre to the free area next to the flight diagram.
   * This is a presentation crop, not a new orbit pivot. Camera targets,
   * captured frames, drag and shared observation links stay centred. */
  private applyCrop(x: number, y: number) {
    if (!x && !y) this.camera.clearViewOffset();
    else this.camera.setViewOffset(innerWidth, innerHeight, x, y, innerWidth, innerHeight);
  }

  private probeLayout() {
    const portrait = matchMedia('(orientation: portrait) and (max-width: 980px)').matches;
    const panel = document.getElementById('probe-panel')!.getBoundingClientRect();
    const width = innerWidth - (portrait ? 0 : panel.width + 24);
    const radius = portrait ? Math.max(22, innerHeight * 16.9 / width) :
      Math.max(24, innerHeight * 20.4 / Math.max(160, width));
    const pixels = innerHeight / (2 * radius * Math.tan(this.camera.fov * Math.PI / 360));
    const x = portrait ? -1.7 * pixels : panel.width * .5 - 1.1 * pixels;
    const y = portrait ? Math.max(48, Math.min(315, innerHeight * .45) / 2 - 33) : 0;
    return { radius, x, y };
  }

  showProbeFrame(show: boolean, animate = false) {
    if (!this.probeFramed) return;
    const { x, y } = show ? this.probeLayout() : { x: 0, y: 0 };
    if (animate && this.flight) {
      const view = this.camera.view;
      this.flight.crop = { from: view?.enabled ? [view.offsetX, view.offsetY] : [0, 0], to: [x, y] };
    } else {
      if (this.flight) this.flight.crop = undefined;
      this.applyCrop(x, y);
    }
  }

  get framingProbe() { return this.probeFramed; }

  frameProbe(immediate = false) {
    const origin = this.probeReturn ?? { pose: this.pose(), view: this.view, cruise: this.cruising };
    const { radius } = this.probeLayout();
    this.flyTo({ radius, polar: 1.025, azimuth: .98, target: [0,0,0] }, 'free', immediate);
    if (this.flight) this.flight.duration = 1.1;
    this.probeReturn = origin;
    this.probeFramed = true;
    this.showProbeFrame(true, true);
  }

  releaseProbe(immediate = false) {
    const origin = this.probeReturn;
    if (origin) {
      this.flyTo(origin.pose, origin.view, immediate);
      if (this.flight) {
        this.flight.duration = .95;
        this.flight.resumeCruise = origin.cruise;
      } else if (origin.cruise) this.toggleCruise();
    }
    this.showProbeFrame(false, Boolean(origin));
    this.probeFramed = false;
  }

  revealSector(radius: number, angle: number, origin: CameraPose, fromAbove: boolean) {
    // Keep the sector inside the narrower dimension, even on a tall phone.
    const aspect = this.camera.aspect;
    const minimum = (radius + 2) / (Math.tan(this.camera.fov * Math.PI / 360) * Math.min(.54, .86 * aspect));
    const lower = origin.polar > Math.PI / 2;
    const polar = fromAbove ? 1.425 : .18;
    this.flyTo({
      radius: Math.max(presetPose(fromAbove ? 'overview' : 'top', aspect).radius, minimum, fromAbove ? 0 : 43),
      polar: lower ? Math.PI - polar : polar,
      // If already looking down, put the marked patch on the far arc.
      azimuth: fromAbove ? -Math.PI / 2 - angle : origin.azimuth,
      target: [0, 0, 0],
    });
  }

  zoom(factor: number) {
    this.stopFlight();
    const pose = this.pose();
    const radius = MathUtils.clamp((this.zoomDestination ?? pose.radius) * factor, MIN_RADIUS, 140);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.zoomDestination = null;
      this.applyPose({ ...pose, radius });
      this.onChange();
    } else this.zoomDestination = radius;
  }

  toggleCruise() {
    if (!this.probeFramed && this.camera.view?.enabled) this.applyCrop(0,0);
    this.probeReturn = undefined;
    if (this.cruising) { this.takeOver(); return; }
    this.clearInertia();
    this.flight = null;
    this.zoomDestination = null;
    this.cruising = true;
    this.cruiseBase = this.pose();
    this.cruisePhase = 0;
    this.view = 'free';
    this.onChange();
  }

  update(dt: number, paused: boolean) {
    if (this.flight) {
      const flight = this.flight;
      flight.elapsed = Math.min(flight.duration, flight.elapsed + dt);
      const t = smooth(flight.elapsed / flight.duration);
      if (flight.crop) {
        const { from, to } = flight.crop;
        this.applyCrop(MathUtils.lerp(from[0], to[0], t), MathUtils.lerp(from[1], to[1], t));
      }
      spherical.set(
        Math.exp(MathUtils.lerp(Math.log(flight.from.radius), Math.log(flight.to.radius), t)),
        MathUtils.lerp(flight.from.polar, flight.to.polar, t),
        MathUtils.lerp(flight.from.azimuth, flight.to.azimuth, t),
      );
      this.controls.target.set(
        MathUtils.lerp(flight.from.target[0], flight.to.target[0], t),
        MathUtils.lerp(flight.from.target[1], flight.to.target[1], t),
        MathUtils.lerp(flight.from.target[2], flight.to.target[2], t),
      );
      this.camera.position.setFromSpherical(spherical).add(this.controls.target);
      this.camera.lookAt(this.controls.target);
      if (flight.elapsed >= flight.duration) {
        this.flight = null;
        if (flight.resumeCruise) this.toggleCruise();
      }
    } else if (this.cruising && this.cruiseBase) {
      if (!paused) this.cruisePhase += dt;
      const p = this.cruisePhase;
      const ramp = 1 - Math.exp(-p * 0.6);
      const base = this.cruiseBase;
      // A low grazing overview must not involuntarily pass through the
      // emitting plane. Free dragging can still reach either hemisphere.
      const sweep = Math.min(.17, Math.abs(base.polar - Math.PI / 2) * .68);
      spherical.set(MathUtils.clamp(base.radius * (1 + Math.sin(p * 0.07) * 0.10 * ramp),MIN_RADIUS,140),
        MathUtils.clamp(base.polar + Math.sin(p * 0.11) * sweep * ramp, 0.08, MAX_POLAR),
        base.azimuth + (p - (1 - Math.exp(-p * 0.6)) / 0.6) * 0.035);
      this.camera.position.setFromSpherical(spherical).add(this.controls.target);
      this.camera.lookAt(this.controls.target);
    } else if (this.zoomDestination !== null) {
      offset.copy(this.camera.position).sub(this.controls.target);
      const next = MathUtils.damp(offset.length(), this.zoomDestination, 10, dt);
      offset.setLength(next);
      this.camera.position.copy(this.controls.target).add(offset);
      if (Math.abs(next - this.zoomDestination) < 0.0001) this.zoomDestination = null;
    } else this.controls.update(dt);
    this.enforceRadius();
    this.camera.updateMatrixWorld();
  }

  private enforceRadius() {
    if (this.camera.position.lengthSq() >= MIN_RADIUS ** 2) return;
    const unit = offset.copy(this.camera.position).sub(this.controls.target).normalize();
    const projection = unit.dot(this.controls.target);
    const distance = Math.sqrt(MIN_RADIUS ** 2 - this.controls.target.lengthSq() + projection ** 2) - projection;
    this.camera.position.copy(this.controls.target).addScaledVector(unit, distance + .00001);
  }

  resize(width: number, height: number) {
    const changed = this.camera.aspect !== width / height;
    const oldPortrait = this.camera.aspect < 0.8;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (changed && this.probeFramed && !document.getElementById('probe-panel')!.hidden) {
      if (this.probeReturn) this.frameProbe(true);
      else this.showProbeFrame(true);
    }
    else if (!this.interacted && this.view === 'overview' && oldPortrait !== (width / height < 0.8)) this.goTo('overview');
  }

  get transitioning() { return this.flight !== null || this.zoomDestination !== null; }
  dispose() { this.events.abort(); this.controls.removeEventListener('start', this.takeOver); this.controls.removeEventListener('change', this.onChange); this.controls.dispose(); }
}
