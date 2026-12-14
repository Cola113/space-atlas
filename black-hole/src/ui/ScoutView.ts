import { DoubleSide, Mesh, PerspectiveCamera, Scene, ShaderMaterial, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { scoutSurface } from '../rendering/Scout';
import finish from '../shaders/scout-material.glsl?raw';

export const modelDialog = `
  <dialog id="scout-view" aria-labelledby="scout-title">
    <header><h2 id="scout-title">飞船模型</h2>
      <button class="icon-button" id="scout-return" autofocus>返回飞行 <i data-lucide="x" aria-hidden="true"></i></button>
    </header>
    <canvas id="scout-canvas" aria-label="飞船三维模型，可以拖动旋转、滚轮或双指缩放"></canvas>
    <footer>
      <span>拖动旋转 · 滚轮或双指缩放</span>
      <div><button class="icon-button" data-scout="bow">船头</button>
        <button class="icon-button" data-scout="belly">机腹</button>
        <button class="icon-button" data-scout="aft">船尾</button></div>
    </footer>
  </dialog>
`;

const poses = {
  bow: [1.21,.71,1.09],
  belly: [.48,-1.85,.78],
  aft: [-1.87,.83,.67],
} as const;

/** Reuse one small context for the diagram stamp and the interactive,
 * depth-tested close view. It is allocated only on first opening a flight. */
export class ScoutView {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(34,1,.05,32);
  private readonly canvas = document.querySelector<HTMLCanvasElement>('#scout-canvas')!;
  private readonly modal = document.querySelector<HTMLDialogElement>('#scout-view')!;
  private renderer?: WebGLRenderer;
  private controls?: OrbitControls;
  private material?: ShaderMaterial;
  private image?: HTMLCanvasElement;
  private disabled = false;
  private readonly resize = new ResizeObserver(() => this.syncSize());
  private frame = 0;
  private lastFrame = 0;
  private radius = 4;
  private dirty = true;
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private readonly suspend: (open: boolean) => void, signal: AbortSignal) {
    const options = {signal};
    document.getElementById('probe-inspect')!.addEventListener('click', () => this.open(),options);
    document.getElementById('scout-return')!.addEventListener('click', () => this.modal.close(),options);
    this.modal.addEventListener('close', () => this.close(),options);
    this.modal.addEventListener('click', event => {
      if (event.target !== this.modal) return;
      const box = this.modal.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) this.modal.close();
    },options);
    this.modal.querySelectorAll<HTMLButtonElement>('[data-scout]').forEach(button =>
      button.addEventListener('click', () => this.look(button.dataset.scout as keyof typeof poses),options));
    signal.addEventListener('abort', () => {
      cancelAnimationFrame(this.frame);
      this.resize.disconnect(); this.controls?.dispose();
      this.material?.dispose(); this.renderer?.dispose();
    }, {once:true});
  }

  get stamp() {
    if (this.image) return this.image;
    if (this.disabled) return undefined;
    // The main ray tracer remains usable on devices without a second
    // context. Hide the close-up action, not the rest of the flight.
    const context = this.canvas.getContext('webgl2',{alpha:true,antialias:true});
    if (!context) {
      this.disabled=true;
      const button = document.querySelector<HTMLButtonElement>('#probe-inspect')!;
      button.disabled=true;
      button.setAttribute('aria-label','距离示意，当前设备无法打开模型特写');
      button.querySelector<HTMLElement>('.probe-enlarge')!.hidden=true;
      return undefined;
    }
    const renderer = new WebGLRenderer({canvas:this.canvas,context,alpha:true,antialias:true});
    this.renderer=renderer;
    this.material = new ShaderMaterial({
      side: DoubleSide,
      vertexShader: `
        attribute float finish;
        varying vec3 vLocal, vNormalLocal;
        varying float vFinish;
        void main() {
          vLocal=position; vNormalLocal=normal; vFinish=finish;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader: `
        varying vec3 vLocal, vNormalLocal;
        varying float vFinish;
        ${finish}
        void main() {
          vec3 color=scoutFinish(vLocal,vNormalLocal,normalize(cameraPosition-vLocal),int(vFinish+.5));
          gl_FragColor=vec4(color/(.94+.33*color),1.);
          #include <colorspace_fragment>
        }
      `,
    });
    this.scene.add(new Mesh(scoutSurface(),this.material));
    renderer.setSize(224,224,false);
    this.camera.position.set(.14,1.9,1.35).setLength(4.1);
    this.camera.lookAt(0,0,0);
    renderer.render(this.scene,this.camera);
    this.image = document.createElement('canvas');
    this.image.width = this.image.height = 224;
    this.image.getContext('2d')!.drawImage(this.canvas,0,0);
    return this.image;
  }

  private syncSize() {
    if (!this.modal.open || !this.renderer) return;
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const radius = Math.max(3.27,4.36/aspect);
    this.camera.position.multiplyScalar(radius/this.radius);
    this.radius = radius;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(2,Math.max(1.55,devicePixelRatio)));
    this.renderer.setSize(width,height,false);
    this.renderer.render(this.scene,this.camera);
  }

  private look(pose: keyof typeof poses) {
    const controls = this.controls!;
    controls.autoRotate=false;
    controls.enableDamping=false;
    controls.update();
    controls.enableDamping=!this.reduce;
    this.camera.position.fromArray(poses[pose]).setLength(this.radius);
    this.camera.lookAt(0,0,0);
    controls.update();
    this.renderer!.render(this.scene,this.camera);
  }

  private open() {
    if (!this.renderer || this.modal.open) return;
    this.suspend(true);
    this.modal.showModal();
    this.controls = new OrbitControls(this.camera,this.canvas);
    this.controls.enablePan=false;
    this.controls.minDistance=1.45;
    this.controls.maxDistance=13;
    this.controls.rotateSpeed=.64;
    this.controls.zoomSpeed=.8;
    this.controls.dampingFactor=.10;
    this.controls.addEventListener('change', () => { this.dirty=true; });
    this.controls.addEventListener('start', () => { this.controls!.autoRotate = false; });
    this.resize.observe(this.canvas);
    this.syncSize();
    this.look('bow');
    this.controls.autoRotate=!this.reduce;
    this.controls.autoRotateSpeed=.85;
    this.lastFrame=performance.now();
    this.frame=requestAnimationFrame(this.draw);
  }

  private draw = (now: number) => {
    if (!this.modal.open || !this.controls) return;
    const dt = Math.min(.06,(now-this.lastFrame)/1000);
    this.lastFrame=now;
    this.controls.update(dt);
    if (this.dirty) { this.renderer!.render(this.scene,this.camera); this.dirty=false; }
    this.frame=requestAnimationFrame(this.draw);
  };

  private close() {
    cancelAnimationFrame(this.frame);
    this.controls?.dispose(); this.controls=undefined;
    this.resize.disconnect();
    this.renderer?.setSize(1,1,false);
    this.suspend(false);
  }
}
