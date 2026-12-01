import * as THREE from 'three';
import simplexSource from 'glsl-noise/simplex/3d.glsl?raw';

const simplex = simplexSource.replace('#pragma glslify: export(snoise)', '');

function makeRandom(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function createSolarProminences({ activityTime, activityEvent, solarFilter, configureMaterial }) {
  let anchor;
  const random = makeRandom(4571);
  const group = new THREE.Group();
  const uSolarFilter = solarFilter || { value: 0 };
  const vertexShader = /* glsl */ `
    uniform float uActivityTime;
    uniform float uActivityEvent;
    uniform float uSolarFilter;
    uniform float uPlumePhase;
    uniform float uPlumeWidth;
    attribute vec3 aTangent;
    varying vec2 vArc;
    varying float vLife;
    varying float vLimbVis;
    #include <logdepthbuf_pars_vertex>
    ${simplex}
    void main() {
      vArc = uv;
      vLife = .34 + .66 * smoothstep(-.8, .85, sin(uActivityTime * .14 + uPlumePhase));
      vec3 p = position;
      float arch = pow(max(sin(uv.x * 3.14159265), 0.0), .8);
      float eddy = snoise(p * 11.0 + vec3(uPlumePhase, uActivityTime * .16, 0.0));
      p += normalize(p) * arch * (eddy * .011 + (vLife - .5) * .04 + uActivityEvent * .028);
      vec2 tangent = (modelViewMatrix * vec4(aTangent, 0.0)).xy;
      float tanLen = length(tangent);
      vec2 radialFallback = normalize((modelViewMatrix * vec4(normalize(p), 0.0)).xy + vec2(1e-4, 0.0));
      vec2 sideDir = tanLen > 0.12 ? vec2(-tangent.y, tangent.x) / tanLen : vec2(-radialFallback.y, radialFallback.x);
      vec2 side = normalize(mix(vec2(-radialFallback.y, radialFallback.x), sideDir, smoothstep(0.06, 0.28, tanLen)));
      float sunRadius = length(modelMatrix[0].xyz);
      float width = uPlumeWidth * (.32 + arch * .68) * (.86 + eddy * .22);
      // A soft camera-facing strip keeps its volume when viewed edge-on without pinching.
      vec2 offset = side * (uv.y - .5) * width * sunRadius;
      vec3 transformed = p;
      #include <project_vertex>
      // Attenuate additive glow when an arch rotates across the front of the bright
      // photosphere disc, keeping crisp luminous arches silhouetted against space at the limb.
      vec3 sunCenterView = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      vec3 rayDir = normalize(mvPosition.xyz);
      float proj = dot(sunCenterView, rayDir);
      float perp = length(sunCenterView - rayDir * proj) / max(sunRadius, 1e-5);
      float inFront = step(length(mvPosition.xyz), length(sunCenterView));
      float discFloor = mix(0.08, 0.34, uSolarFilter);
      vLimbVis = mix(1.0, mix(discFloor, 1.0, smoothstep(0.84, 1.015, perp)), inFront);
      gl_Position.xy += (projectionMatrix * vec4(offset, 0.0, 0.0)).xy;
      #include <logdepthbuf_vertex>
    }
  `;
  const fragmentShader = /* glsl */ `
    uniform float uActivityTime;
    uniform float uActivityEvent;
    uniform float uSolarFilter;
    uniform float uPlumePhase;
    varying vec2 vArc;
    varying float vLife;
    varying float vLimbVis;
    #include <logdepthbuf_pars_fragment>
    ${simplex}
    void main() {
      float t = uActivityTime;
      vec3 p = vec3(vArc.x * 9.0 - t * .18, vArc.y * 3.2, uPlumePhase + t * .08);
      float billow = snoise(p) + .35 * snoise(p * 2.7);
      float across = (vArc.y - .5) * 2.0;
      float spine = .14 * sin(vArc.x * 16.0 - t * .55 + uPlumePhase) + billow * .11;
      float radial = (across - spine) * 2.35;
      float veil = exp(-radial * radial);
      float fineLoop = exp(-pow((across - spine * 0.65) * 4.2, 2.0));
      float strands = .5 + .5 * snoise(vec3(vArc.x * 23.0 - t * .68,
        across * 15.0 + billow * 1.9, uPlumePhase));
      float wisps = smoothstep(-.22, .74, billow);
      float density = (veil * (.12 + wisps * .88) * (.38 + strands * .62) + fineLoop * strands * .45);
      float edge = 1.0 - smoothstep(.62, 1.0, abs(across));
      float feet = smoothstep(0.0, .06, vArc.x) * (1.0 - smoothstep(.94, 1.0, vArc.x));
      vec3 contColor = mix(vec3(.96, .14, .015), vec3(1.0, .58, .12), clamp(strands * wisps * 0.85 + fineLoop * 0.4, 0.0, 1.0));
      vec3 haColor = mix(vec3(.98, .055, .075), vec3(1.0, .38, .32), clamp(strands * wisps * 0.8 + fineLoop * 0.45, 0.0, 1.0));
      vec3 color = mix(contColor, haColor, uSolarFilter);
      float boost = (vLife * 1.08 + uActivityEvent * .16) * (1.0 + uSolarFilter * .35);
      float alpha = clamp(density * edge * feet * boost * vLimbVis, 0.0, 1.0);
      if (alpha <= 0.002) discard;
      gl_FragColor = vec4(color, alpha);
      #include <logdepthbuf_fragment>
      #include <colorspace_fragment>
    }
  `;
  // Concentrate arches in realistic solar active / prominence latitude belts (+/-12..46 deg)
  // distributed cleanly in longitude so limb prominences remain visible from every azimuth.
  const beltConfigs = [
    { lon: 0.36, lat: 0.32 },
    { lon: 1.42, lat: -0.44 },
    { lon: 2.48, lat: 0.56 },
    { lon: 3.55, lat: -0.28 },
    { lon: 4.58, lat: 0.42 },
    { lon: 5.62, lat: -0.58 },
  ];
  for (const [index, cfg] of beltConfigs.entries()) {
    const lon = cfg.lon + (random() - 0.5) * 0.16;
    const lat = cfg.lat + (random() - 0.5) * 0.10;
    const cosLat = Math.cos(lat);
    const normal = new THREE.Vector3(
      Math.cos(lon) * cosLat,
      Math.sin(lat),
      Math.sin(lon) * cosLat,
    ).normalize();
    const refUp = Math.abs(normal.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const east = new THREE.Vector3().crossVectors(refUp, normal).normalize();
    const north = new THREE.Vector3().crossVectors(normal, east).normalize();
    const tilt = (random() - 0.5) * 0.95;
    const tangent = east.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(north, Math.sin(tilt)).normalize();
    const binormal = new THREE.Vector3().crossVectors(normal, tangent).normalize();
    const spread = 0.075 + random() * 0.068;
    const archHeight = 0.075 + random() * 0.155;
    const phase = index * 1.73 + random();
    const points = [];
    for (let i = 0; i <= 48; i++) {
      const t = (i / 48) * Math.PI;
      const arch = Math.pow(Math.sin(t), 0.88);
      const foot =
        spread * Math.cos(t) + Math.sin(t) * Math.sin(t * 2 + phase) * 0.028;
      points.push(
        normal
          .clone()
          .multiplyScalar(Math.cos(foot))
          .addScaledVector(tangent, Math.sin(foot))
          .multiplyScalar(
            0.995 + archHeight * arch * (0.88 + 0.12 * Math.sin(t * 3 + phase)),
          )
          .addScaledVector(binormal, arch * Math.sin(t * 2 + phase) * 0.024),
      );
    }
    const curve = new THREE.CatmullRomCurve3(points);
    if (index === 0) anchor = { point: curve.getPointAt(.5), phase };
    const positions = [],
      tangents = [],
      uvs = [],
      indices = [];
    const segments = 96;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const point = curve.getPointAt(u);
      const tangentAt = curve.getTangentAt(u);
      for (const side of [0, 1]) {
        positions.push(...point);
        tangents.push(...tangentAt);
        uvs.push(u, side);
      }
      if (i < segments) {
        const v = i * 2;
        indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute(
      "aTangent",
      new THREE.Float32BufferAttribute(tangents, 3),
    );
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uActivityTime: activityTime,
        uActivityEvent: activityEvent,
        uSolarFilter,
        uPlumePhase: { value: phase },
        uPlumeWidth: { value: 0.088 + random() * 0.044 },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    configureMaterial?.(material);
    const plume = new THREE.Mesh(geometry, material);
    plume.frustumCulled = false;
    group.add(plume);
  }
  return { group, anchor };
}
