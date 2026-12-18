import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { skyVertex, skyFragment, starVertex, starFragment } from './volume-shaders';
import { defaultStructure, PILLAR_PARTS, validateStructure, type PillarStructure } from './pillar-structure';

type XYZ = [number, number, number];
const viewpoints: Record<string, [XYZ, XYZ]> = {
  overview: [[-7, 4, 164], [7, 3, 0]],
  side: [[184, 29, 31], [0, 0, 0]],
  tip: [[2, 25, 38], [19, 15, -3]],
  channel: [[7, 1, 37], [-8, 5, -38]],
};

// Paired control points keep the gaze on the cloud edges as the camera
// clears the middle pillar to the west and curves round behind it.
const path = (points: XYZ[]) => new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
const tourEye = path([
  viewpoints.overview[0], [-1, 4, 103], [6, 4, 57], [1, 13, 30],
  [-11, 23, 4], [-5, 26, -28], [31, 25, -46], [94, 32, -21], viewpoints.side[0],
]);
const tourFocus = path([
  viewpoints.overview[1], [7, 2, 0], [1, 4, -22], [12, 15, -6],
  [18, 19, -4], [17, 16, -2], [13, 7, 0], [7, 2, 0], viewpoints.side[1],
]);
const duration = 30;

function fieldTexture(data: Uint8Array, w: number, h: number, d: number, noise = false) {
  const tex = new T.Data3DTexture(data, w, h, d);
  tex.format = noise ? T.RGBAFormat : T.RedFormat;
  tex.minFilter = tex.magFilter = T.LinearFilter;
  if (noise) tex.wrapS = tex.wrapT = tex.wrapR = T.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export class Pillars3DViewer {
  private renderer: T.WebGLRenderer;
  private scene = new T.Scene();
  private camera = new T.PerspectiveCamera(36, 1, .1, 1500);
  private controls: OrbitControls;
  private readonly uniforms = {
    infrared: { value: .55 },
    volume: { value: null as T.Data3DTexture | null },
    grain: { value: null as T.Data3DTexture | null },
    lens: { value: new T.Vector2() },
    basis: { value: new T.Matrix3() },
    eye: { value: this.camera.position },
    pointScale: { value: 1 },
    stepSize: { value: .68 },
    selectedPart: { value: -1 },
    isolated: { value: false },
    densityScale: { value: 1 },
    clipEnabled: { value: false },
    clipHeight: { value: false },
    cutPosition: { value: 80 },
  };
  private flight: { from: T.Vector3; pivot: T.Vector3; to: T.Vector3; target: T.Vector3; time: number } | null = null;
  private tourTime = 0;
  private touring = false;
  private keys = new Set<string>();
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private width = 1;
  private height = 1;
  private moving = false;
  private ready = false;
  private manual = false;
  private factor = 1;
  private slowFrames = 0;
  private disposed = false;
  private loading = new AbortController();
  private structure = defaultStructure();

  constructor(canvas: HTMLCanvasElement, private wake: () => void, private onChange: () => void) {
    this.renderer = new T.WebGLRenderer({ canvas, powerPreference:'high-performance', alpha:false });
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 510;
    this.controls.zoomToCursor = true;
    this.controls.rotateSpeed = .52;
    this.controls.panSpeed = .76;
    this.controls.autoRotateSpeed = .48;
    this.controls.addEventListener('start', () => {
      this.manual = true;
      this.stop();
    });
    this.controls.addEventListener('change', () => { if (this.manual) this.wake(); });
    this.controls.addEventListener('end', () => { this.manual = false; this.wake(); });
  }

  async init() {
    const response = await fetch('/pillars-of-creation/volume.bin', { signal: this.loading.signal });
    if (!response.ok || !response.body) throw Error('M16 volume unavailable');
    const unpacked = response.body.pipeThrough(new DecompressionStream('gzip'));
    const data = new Uint8Array(await new Response(unpacked).arrayBuffer());
    if (data.length !== 192*192*320) throw Error('Invalid M16 field');
    if (this.disposed) return;
    let seed = 57631;
    const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
    const noise = new Uint8Array(64**3*4);
    for (let i=0; i<noise.length; i++) noise[i] = random()*256;
    this.uniforms.volume.value = fieldTexture(data, 192, 192, 320);
    this.uniforms.grain.value = fieldTexture(noise, 64, 64, 64, true);
    // This full-screen pass integrates a new ray per pixel. No photograph is
    // mapped to geometry, and rotating past the silhouette reveals the back.
    const pass = new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: skyVertex, fragmentShader: skyFragment,
      depthWrite:false, depthTest:false,
    }));
    pass.frustumCulled = false;
    this.scene.add(pass);

    const geometry = new T.BufferGeometry();
    const positions = [], powers = [], colors = [];
    for (let i=0; i<56000; i++) {
      const r = i<800 ? 120*Math.cbrt(random()) : 280+random()*220;
      const z = random()*2-1, t = random()*Math.PI*2, a = Math.sqrt(1-z*z);
      positions.push(r*a*Math.cos(t),r*z,r*a*Math.sin(t));
      powers.push(.24 + .39*random() + .51*Math.pow(random(), 22));
      const warmth = random();
      colors.push(.68+warmth*.42,.78+random()*.18,1.1-warmth*.36);
    }
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('power',new T.Float32BufferAttribute(powers,1));
    geometry.setAttribute('tint',new T.Float32BufferAttribute(colors,3));
    const stars = new T.Points(geometry, new T.ShaderMaterial({
      uniforms:this.uniforms, vertexShader:starVertex, fragmentShader:starFragment,
      blending:T.AdditiveBlending, transparent:true, depthWrite:false, depthTest:false,
    }));
    this.scene.add(stars);
    this.ready = true;
    this.reset();
  }

  setBlend(value:number) { this.uniforms.infrared.value = T.MathUtils.clamp(value,0,1); }
  structureState() { return { ...this.structure }; }
  setStructure(value: Partial<PillarStructure>) {
    this.structure = validateStructure({ ...this.structure, ...value });
    const s = this.structure;
    this.uniforms.selectedPart.value = s.selected;
    this.uniforms.isolated.value = s.isolated;
    this.uniforms.densityScale.value = s.opacity;
    this.uniforms.clipEnabled.value = s.clipping;
    this.uniforms.clipHeight.value = s.axis === 'height';
    this.uniforms.cutPosition.value = s.cut;
    this.wake();
  }
  focusPart(index: number) {
    const part = PILLAR_PARTS[index];
    if (!part) return;
    this.setStructure({ selected: index });
    this.stop();
    const to = new T.Vector3(...part.eye), target = new T.Vector3(...part.center);
    // Frame the source-model bounds with room for the reconstructed diffuse
    // base. A fixed close-up distance cuts off the tallest cloud on phones.
    const halfFov = this.camera.fov*Math.PI/360;
    const halfAngle = Math.min(halfFov,Math.atan(Math.tan(halfFov)*this.camera.aspect));
    const radius = Math.hypot(...part.span)/2;
    to.sub(target).setLength(radius/Math.sin(halfAngle)*1.12).add(target);
    if (this.reduced.matches) {
      this.camera.position.copy(to); this.controls.target.copy(target); this.controls.update();
    } else this.flight = { from: this.camera.position.clone(), pivot: this.controls.target.clone(), to, target, time: 0 };
    this.wake();
  }
  get orbiting() { return this.controls.autoRotate; }
  get animating() { return this.touring || this.orbiting || !!this.flight || this.keys.size > 0; }
  get tourProgress() { return this.tourTime / duration; }
  get tourPlaying() { return this.touring; }
  toggleTour() {
    if (!this.tourTime && !this.touring) this.reset();
    this.touring = !this.touring;
    this.onChange();
    this.wake();
  }
  setAutoOrbit(enabled:boolean) {
    this.flight = null;
    this.tourTime = 0;
    this.touring = false;
    this.controls.autoRotate = enabled;
    this.onChange();
    this.wake();
  }
  private stop() {
    this.setAutoOrbit(false);
    this.keys.clear();
  }
  release() {
    this.keys.clear();
    this.manual = false;
  }
  key(key:string, down:boolean) {
    if (!down) { if (this.keys.delete(key)) this.wake(); return; }
    if (this.orbiting || this.flight || this.touring || this.tourTime) this.setAutoOrbit(false);
    this.keys.add(key);
    this.wake();
  }
  zoomBy(factor:number) {
    this.stop();
    const target = this.controls.target;
    this.camera.position.sub(target).multiplyScalar(1/factor).add(target);
    this.controls.update();
  }
  go(name:string, instant = false) {
    if (!Object.hasOwn(viewpoints,name)) return;
    this.stop();
    const [pos, focus] = viewpoints[name];
    const to = new T.Vector3(...pos);
    const target = new T.Vector3(...focus);
    if (name === 'overview' || name === 'side') {
      to.sub(target).multiplyScalar(Math.max(1, .78/this.camera.aspect)).add(target);
    }
    if (instant || this.reduced.matches) {
      this.camera.position.copy(to);
      this.controls.target.copy(target);
      this.controls.update();
    } else {
      this.flight = { from:this.camera.position.clone(), pivot:this.controls.target.clone(), to, target, time:0 };
    }
    this.wake();
  }
  reset() { this.go('overview',true); }
  pose() {
    return [...this.camera.position.toArray(), ...this.controls.target.toArray(), Number(this.orbiting)];
  }
  restore(pose:number[]) {
    if (pose.length !== 7 || !pose.every(n=> Number.isFinite(n) && Math.abs(n)<800)) return;
    const from = new T.Vector3().fromArray(pose);
    const target = new T.Vector3().fromArray(pose,3);
    if (from.distanceTo(target)<1 || target.length()>260) return;
    this.camera.position.copy(from);
    this.controls.target.copy(target);
    this.controls.update();
    this.setAutoOrbit(pose[6] === 1 && !this.reduced.matches);
  }
  resize(w:number,h:number) {
    this.width = w;
    this.height = h;
    this.camera.aspect = w/h;
    this.camera.fov = w<h ? 45 : 36;
    this.camera.updateProjectionMatrix();
    const k = Math.tan(this.camera.fov*Math.PI/360);
    this.uniforms.lens.value.set(k*w/h,k);
  }

  render(dt:number) {
    if (!this.ready || this.disposed) return;
    if (this.touring) {
      this.tourTime = Math.min(duration, this.tourTime + dt);
      const t = this.tourProgress;
      // Constant pace through the middle, soft take-off and landing.
      const u = t < .1 ? 5*t*t : t > .9 ? .9-5*(1-t)**2 : t-.05;
      tourEye.getPoint(u/.9,this.camera.position);
      tourFocus.getPoint(u/.9,this.controls.target);
      const pullback = Math.max(0,.78/this.camera.aspect-1) * T.MathUtils.smoothstep(Math.abs(t-.5),.27,.5);
      this.camera.position.lerp(this.controls.target,-pullback);
      if (t === 1) this.setAutoOrbit(false);
    } else if (this.flight) {
      const f = this.flight;
      f.time += dt;
      const t = T.MathUtils.smootherstep(f.time,0,1.45);
      this.camera.position.lerpVectors(f.from,f.to,t);
      this.controls.target.lerpVectors(f.pivot,f.target,t);
      if (t===1) this.flight = null;
    }
    if (this.keys.size) {
      const held = (k:string) => Number(this.keys.has(k));
      const delta = new T.Vector3(held('d')-held('a'),held('e')-held('q'),held('s')-held('w'))
        .normalize().applyQuaternion(this.camera.quaternion).multiplyScalar(dt*(held('shift')?60:20));
      this.camera.position.add(delta);
      this.controls.target.add(delta);
    }
    const excess = this.controls.target.clone().clampLength(0,260).sub(this.controls.target);
    this.controls.target.add(excess);
    this.camera.position.add(excess);
    this.controls.update(dt);
    this.camera.updateMatrixWorld();
    this.uniforms.basis.value.setFromMatrix4(this.camera.matrixWorld);
    const moving = this.animating || this.manual;
    if (moving && this.moving && dt>.043 && ++this.slowFrames > 8 && this.factor>.55) {
      this.factor *= .82;
      this.slowFrames = 0;
    }
    this.moving = moving;
    const pixels = moving ? 840000*this.factor*this.factor : 2200000;
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(pixels/(this.width*this.height)));
    const w = Math.round(this.width*scale), h = Math.round(this.height*scale);
    if (this.renderer.domElement.width!==w || this.renderer.domElement.height!==h) this.renderer.setSize(w,h,false);
    this.uniforms.pointScale.value = Math.min(w*1.4,h)/755;
    this.uniforms.stepSize.value = moving ? (this.factor < .9 ? 1.13 : .82) : .64;
    this.renderer.render(this.scene,this.camera);
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.loading.abort();
    this.controls.dispose();
    this.scene.traverse(obj=>{
      if (obj instanceof T.Mesh || obj instanceof T.Points) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
    });
    this.uniforms.volume.value?.dispose();
    this.uniforms.grain.value?.dispose();
    this.renderer.dispose();
  }
}
