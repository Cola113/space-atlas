import * as THREE from 'three';
import { PLUME_NOISE_GLSL } from './surface/cryo-plume.js';
import { additionalLandingSites } from './surface/sites.js';

export const OCCATOR = Object.freeze({
  latitude: additionalLandingSites.ceres.latitude, longitude: additionalLandingSites.ceres.longitude,
  title: '奥卡托 · 日照雾霭示意',
  text: '黎明号图像曾被解读为日间短暂雾霭，后续分析未复现。Herschel 2014 探测到谷神星水汽，未确定来自奥卡托。画面按日照展示这一假说。',
  source: 'https://pubmed.ncbi.nlm.nih.gov/26659183/',
});

export const EUROPA_PLUME = Object.freeze({
  latitude: -67, longitude: 180, heightKm: 200, displayHeightScale: 1.6,
  title: '南极候选羽流',
  text: '此为候选演示。JWST 2023 未检出局部羽流。哈勃 2013–2016 年报告候选紫外信号，2026 年重分析削弱了证据。背景外逸层另有研究，局部喷发仍待确认。',
  source: 'https://doi.org/10.1051/0004-6361/202659406',
});

export function occatorHazeStrength(solarAltitudeSine, enabled = true) {
  // Elevation comes from the same dated solar direction as both views' lighting.
  // The transition angle is artistic, since no optical depth curve was established.
  return enabled && Number.isFinite(solarAltitudeSine)
    ? THREE.MathUtils.smoothstep(solarAltitudeSine, 0, Math.sin(Math.PI / 9))
    : 0;
}

export function candidatePlumeStage(progress, enabled = true) {
  if (!enabled || !Number.isFinite(progress) || progress < 0 || progress >= 1)
    return { height: 0, strength: 0 };
  return {
    height: 0.46 + 0.54 * THREE.MathUtils.smoothstep(progress, 0, 0.4),
    strength: THREE.MathUtils.smoothstep(progress, 0, 0.2) * (1 - THREE.MathUtils.smoothstep(progress, 0.45, 1)),
  };
}

// Thin scattering volumes. Rasterize the front of the enclosure with regular
// scene depth, then integrate the density along each ray inside its unit sphere.
export function createVolatileScatter(kind) {
  const jet = kind === 'jet';
  const uniforms = {
    uViewer: { value: new THREE.Vector3() },
    uTime: { value: 0 },
    uStrength: { value: 0 },
    uCosPhase: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    defines: { CANDIDATE_JET: Number(jet) },
    uniforms,
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uViewer;
      uniform float uTime;
      uniform float uStrength;
      uniform float uCosPhase;
      varying vec3 vLocal;
      ${PLUME_NOISE_GLSL}

      float densityAt(vec3 p) {
        float shell = 1.0 - smoothstep(0.64, 1.0, dot(p, p));
        #if CANDIDATE_JET == 1
          float h = p.y * 0.5 + 0.5;
          float rise = mix(0.115, 0.52, h);
          vec2 core = p.xz - vec2(0.19 * h * h, -0.08 * h);
          float r = length(core) / rise;
          float stream = pFbm(vec2(atan(core.y, core.x + 0.0001) * 1.65 + r, h * 7.0 - uTime * 1.1));
          float filaments = mix(0.24, 1.45, smoothstep(0.19, 0.70, stream));
          float cone = (0.70 * exp(-r * r * 2.7) + 0.4 * exp(-r * r * 0.68));
          return shell * cone * filaments * (1.0 - smoothstep(0.51, 1.0, h));
        #else
          vec2 ground = p.xz * vec2(3.1, 4.0);
          float curl = pFbm(ground + vec2(uTime * 0.18, -uTime * 0.065));
          float ribs = pNoise(vec2(p.x * 4.0 + p.z * 1.6, p.y * 2.4 + curl - uTime * 0.06));
          float sheet = exp(-pow((p.y - 0.36 * curl + 0.19) * 1.7, 2.0));
          return shell * sheet * (0.17 + 0.97 * curl * ribs);
        #endif
      }

      void main() {
        vec3 direction = normalize(vLocal - uViewer);
        float along = dot(vLocal, direction);
        float gap = along * along - dot(vLocal, vLocal) + 1.0;
        if (gap <= 0.0) discard;
        float halfPath = sqrt(gap);
        float stepLength = halfPath * (2.0 / 12.0);
        vec3 start = vLocal + direction * (-along - halfPath);
        float column = 0.0;
        for (int i = 0; i < 12; i++) column += densityAt(start + direction * (float(i) + 0.5) * stepLength);
        float phase = 0.66 + min(0.7, hgPhase(uCosPhase, 0.52) * 2.1);
        #if CANDIDATE_JET == 1
          vec3 shade = vec3(0.45, 0.63, 0.79);
          float opacity = 2.25;
        #else
          vec3 shade = vec3(0.57, 0.61, 0.66);
          float opacity = 1.0;
        #endif
        float alpha = 1.0 - exp(-column * stepLength * opacity * phase * uStrength);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(shade, min(alpha, 0.58));
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), material);
  mesh.name = jet ? 'europa-candidate-plume' : 'occator-haze';
  mesh.visible = false;
  const matrix = new THREE.Matrix4();
  const center = new THREE.Vector3();
  const sunDirection = new THREE.Vector3(0, 1, 0);
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    uniforms.uViewer.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(matrix.copy(mesh.matrixWorld).invert());
    center.setFromMatrixPosition(mesh.matrixWorld).sub(camera.position).normalize();
    uniforms.uCosPhase.value = center.dot(sunDirection);
  };
  return {
    mesh,
    update({ strength, time, sun }) {
      mesh.visible = strength > 0.002;
      uniforms.uStrength.value = strength;
      uniforms.uTime.value = time % 360;
      sunDirection.copy(sun);
    },
  };
}
