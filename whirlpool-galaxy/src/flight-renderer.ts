import { createField, FIELD_SIZE, NOISE_SIZE, STAR_COUNT } from './flight-field';
import { triangle, volume, particles, starlight } from './flight-shaders';
import type { basis } from './flight-view';

const presets = [
  { pixels: 245000, samples: 24, starSamples: 8, fraction: .35 },
  { pixels: 560000, samples: 40, starSamples: 12, fraction: .64 },
  { pixels: 1400000, samples: 64, starSamples: 16, fraction: 1 },
];

export function createRenderer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { alpha: false, depth: false, antialias: false });
  if (!context) throw new Error('WebGL 2 unavailable');
  const gl = context;
  const cleanup: (() => void)[] = [];
  function dispose() { for (const release of cleanup.splice(0)) release(); }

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
    const { field, noise, stars } = createField();
    texture(gl.TEXTURE0, gl.TEXTURE_2D, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, FIELD_SIZE, FIELD_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, field);
    texture(gl.TEXTURE1, gl.TEXTURE_3D, gl.REPEAT);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise);
    const buffer = gl.createBuffer();
    cleanup.push(() => gl.deleteBuffer(buffer));
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const software = debug && /swiftshader|llvmpipe|software|microsoft basic render/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
    let quality = software ? 0 : matchMedia('(pointer: coarse), (max-width: 900px)').matches ? 1 : 2;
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
          gl.uniform1f(pass.scale, Math.max(.65, Math.sqrt(h / 850)));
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
