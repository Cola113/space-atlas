import { createField, NOISE_SIZE, STAR_COUNT } from './flight-field';
import { triangle, volume, particles, starlight } from './flight-shaders';
import type { basis } from './flight-view';

const presets = [
  { pixels: 275000, samples: 26, starSamples: 10, fraction: .29 },
  { pixels: 660000, samples: 42, starSamples: 14, fraction: .62 },
  { pixels: 1440000, samples: 64, starSamples: 20, fraction: 1 },
];

// The data map, unlike the Hubble panorama, is only requested after the
// user opens the spatial view. Neither paper-thin layer nor RGB backdrop.
async function readBlob(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('M51 guide unavailable');
  return response.blob();
}

export async function loadGuide() {
  const [a, b] = await Promise.all([
    readBlob('/whirlpool-galaxy/field.webp'),
    readBlob('/whirlpool-galaxy/continuum.webp'),
  ]);
  const field = await createImageBitmap(a, { colorSpaceConversion: 'none' });
  try {
    const continuum = await createImageBitmap(b, { colorSpaceConversion: 'none' });
    return { field, continuum, close() { field.close(); continuum.close(); } };
  } catch (error) {
    field.close();
    throw error;
  }
}

export type Guide = Awaited<ReturnType<typeof loadGuide>>;

function readGuide(guide: ImageBitmap) {
  const canvas = document.createElement('canvas');
  canvas.width = guide.width;
  canvas.height = guide.height;
  const context = canvas.getContext('2d')!;
  context.drawImage(guide, 0, 0);
  return context.getImageData(0, 0, canvas.width, canvas.height).data;
}

export function createRenderer(canvas: HTMLCanvasElement, { field: guide, continuum }: Guide) {
  const context = canvas.getContext('webgl2', { alpha: false, depth: false, antialias: false });
  if (!context) throw new Error('WebGL 2 unavailable');
  const gl = context;
  const cleanup: (() => void)[] = [];
  function dispose() {
    gl.useProgram(null);
    for (const release of cleanup.splice(0)) release();
  }

  function program(vertex: string, fragment: string) {
    const object = gl.createProgram()!;
    cleanup.push(() => gl.deleteProgram(object));
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(object, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(object);
    if (!gl.getProgramParameter(object, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(object) || 'Program link failed');
    }
    gl.useProgram(object);
    const uniform = (name: string) => gl.getUniformLocation(object, name);
    gl.uniform1i(uniform('uGuide'), 0);
    gl.uniform1i(uniform('uNoise'), 1);
    gl.uniform1i(uniform('uContinuum'), 2);
    return { object, eye: uniform('uEye'), forward: uniform('uForward'), up: uniform('uUp'),
      right: uniform('uRight'), lens: uniform('uLens'), steps: uniform('uSteps'), scale: uniform('uScale') };
  }

  function texture(unit: number, target: number, wrap: number) {
    const handle = gl.createTexture();
    cleanup.push(() => gl.deleteTexture(handle));
    gl.activeTexture(unit);
    gl.bindTexture(target, handle);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  }

  try {
    const gas = program(triangle, volume), points = program(particles, starlight);
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const software = debug && /swiftshader|llvmpipe|software|microsoft basic render/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
    let quality = software ? 0 : matchMedia('(pointer: coarse), (max-width: 900px)').matches ? 1 : 2;
    const field = readGuide(guide);
    const { noise, stars } = createField(field, guide.width, guide.height, Math.round(STAR_COUNT * presets[quality].fraction));
    texture(gl.TEXTURE0, gl.TEXTURE_2D, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, guide.width, guide.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, field);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    texture(gl.TEXTURE1, gl.TEXTURE_3D, gl.REPEAT);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise);
    texture(gl.TEXTURE2, gl.TEXTURE_2D, gl.CLAMP_TO_EDGE);
    const levels = readGuide(continuum);
    const scalar = new Uint8Array(continuum.width * continuum.height);
    for (let i = 0; i < scalar.length; i++) scalar[i] = levels[i * 4];
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, continuum.width, continuum.height, 0, gl.RED, gl.UNSIGNED_BYTE, scalar);
    const buffer = gl.createBuffer();
    cleanup.push(() => gl.deleteBuffer(buffer));
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    let frames = 0;

    function render(camera: ReturnType<typeof basis>, width: number, height: number) {
      const mode = presets[quality];
      const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(mode.pixels / (width * height)));
      const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w; canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      for (const pass of [gas, points]) {
        gl.useProgram(pass.object);
        gl.uniform3fv(pass.eye, camera.eye);
        gl.uniform3fv(pass.up, camera.up);
        gl.uniform3fv(pass.forward, camera.forward);
        gl.uniform3fv(pass.right, camera.right);
        gl.uniform2f(pass.lens, camera.fov * camera.aspect, camera.fov);
        if (pass === gas) {
          gl.disable(gl.BLEND);
          gl.uniform1i(pass.steps, mode.samples);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        } else {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.uniform1i(pass.steps, mode.starSamples);
          gl.uniform1f(pass.scale, Math.max(.72, Math.sqrt(h / 860)));
          gl.drawArrays(gl.POINTS, 0, Math.round(STAR_COUNT * mode.fraction));
        }
      }
      if (!frames && gl.getError() !== gl.NO_ERROR) throw new Error('Initial WebGL frame failed');
      frames++;
    }
    return { render, dispose, get frames() { return frames; }, get quality() { return quality; },
      lower() { if (quality > 0) quality--; } };
  } catch (error) {
    dispose();
    throw error;
  }
}
