import { GLSL3, LinearFilter, NoBlending, ShaderMaterial, Vector2, WebGLRenderTarget,
  type Texture, type TextureDataType } from 'three';
import vertex from '../black-hole/src/shaders/fullscreen.vert.glsl?raw';
import filter from '../black-hole/src/shaders/bloom.frag.glsl?raw';
import output from '../black-hole/src/shaders/output.frag.glsl?raw';

export const hdrTarget = (type: TextureDataType) => new WebGLRenderTarget(1, 1, {
  type, depthBuffer: false, stencilBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter,
});
const options = { vertexShader: vertex, glslVersion: GLSL3, depthTest: false, depthWrite: false,
  blending: NoBlending, toneMapped: false };

export class BloomPyramid {
  private readonly down;
  private readonly up;
  readonly filter = new ShaderMaterial({ ...options, fragmentShader: filter, uniforms: {
    uSource: { value: null as Texture | null }, uCoarser: { value: null as Texture | null },
    uTexel: { value: new Vector2() }, uThreshold: { value: 0 }, uUpsample: { value: false },
  } });
  readonly output = new ShaderMaterial({ ...options, fragmentShader: output, uniforms: {
    uScene: { value: null as Texture | null }, uBloom: { value: null as Texture | null },
    uExposure: { value: 1 }, uBloomAmount: { value: 0 },
  } });

  constructor(type: TextureDataType, levels = 4) {
    this.down = Array.from({ length: levels }, () => hdrTarget(type));
    this.up = this.down.slice(1).map(() => hdrTarget(type));
  }

  resize(width: number, height: number) {
    this.down.forEach((target, i) => {
      const w = Math.max(1, width >> (i + 1)), h = Math.max(1, height >> (i + 1));
      target.setSize(w, h);
      this.up[i]?.setSize(w, h);
    });
  }

  render(source: WebGLRenderTarget, exposure: number, amount: number, threshold: number,
    pass: (material: ShaderMaterial, target: WebGLRenderTarget | null) => void,
    destination: WebGLRenderTarget | null = null) {
    const uniforms = this.filter.uniforms;
    let blurred = source;
    if (amount > 0) {
      uniforms.uUpsample.value = false;
      this.down.forEach((target, i) => {
        uniforms.uThreshold.value = i === 0 ? threshold : 0;
        uniforms.uSource.value = uniforms.uCoarser.value = blurred.texture;
        uniforms.uTexel.value.set(1 / blurred.width, 1 / blurred.height);
        pass(this.filter, target);
        blurred = target;
      });
      uniforms.uUpsample.value = true;
      for (let i = this.up.length - 1; i >= 0; i--) {
        uniforms.uSource.value = this.down[i].texture;
        uniforms.uCoarser.value = blurred.texture;
        uniforms.uTexel.value.set(1 / this.down[i].width, 1 / this.down[i].height);
        pass(this.filter, this.up[i]);
        blurred = this.up[i];
      }
    }
    this.output.uniforms.uScene.value = source.texture;
    this.output.uniforms.uBloom.value = blurred.texture;
    this.output.uniforms.uExposure.value = exposure;
    this.output.uniforms.uBloomAmount.value = amount;
    pass(this.output, destination);
  }

  dispose() {
    this.filter.dispose();
    this.output.dispose();
    for (const target of [...this.down, ...this.up]) target.dispose();
  }
}
