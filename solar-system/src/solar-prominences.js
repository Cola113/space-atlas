import * as THREE from 'three';
import simplexSource from 'glsl-noise/simplex/3d.glsl?raw';

const simplex = simplexSource.replace('#pragma glslify: export(snoise)', '');

function makeRandom(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function createSolarProminences({ activityTime, activityEvent, configureMaterial }) {
  let anchor;
  const random = makeRandom(4571);
  const group = new THREE.Group();
  const vertexShader = /* glsl */ `
    uniform float uActivityTime;
    uniform float uActivityEvent;
    uniform float uPlumePhase;
    uniform float uPlumeWidth;
    attribute vec3 aTangent;
    varying vec2 vArc;
    varying float vLife;
    #include <logdepthbuf_pars_vertex>
    ${simplex}
    void main() {
      vArc = uv;
      vLife = .28 + .72 * smoothstep(-.8, .85, sin(uActivityTime * .14 + uPlumePhase));
      vec3 p = position;
      float arch = pow(max(sin(uv.x * 3.14159265), 0.0), .8);
      float eddy = snoise(p * 11.0 + vec3(uPlumePhase, uActivityTime * .16, 0.0));
      p += normalize(p) * arch * (eddy * .014 + (vLife - .5) * .045 + uActivityEvent * .03);
      vec2 tangent = (modelViewMatrix * vec4(aTangent, 0.0)).xy;
      vec2 side = vec2(-tangent.y, tangent.x) / max(length(tangent), .0001);
      float width = uPlumeWidth * (.35 + arch * .65) * (.85 + eddy * .25);
      // A soft camera-facing strip keeps its volume when viewed edge-on.
      vec2 offset = side * (uv.y - .5) * width * length(modelMatrix[0].xyz);
      vec3 transformed = p;
      #include <project_vertex>
      gl_Position.xy += (projectionMatrix * vec4(offset, 0.0, 0.0)).xy;
      #include <logdepthbuf_vertex>
    }
  `;
  const fragmentShader = /* glsl */ `
    uniform float uActivityTime;
    uniform float uActivityEvent;
    uniform float uPlumePhase;
    varying vec2 vArc;
    varying float vLife;
    #include <logdepthbuf_pars_fragment>
    ${simplex}
    void main() {
      float t = uActivityTime;
      vec3 p = vec3(vArc.x * 8.0 - t * .18, vArc.y * 3.0, uPlumePhase + t * .08);
      float billow = snoise(p) + .35 * snoise(p * 2.7);
      float across = (vArc.y - .5) * 2.0;
      float spine = .19 * sin(vArc.x * 17.0 - t * .6 + uPlumePhase) + billow * .13;
      float radial = (across - spine) * 1.9;
      float veil = exp(-radial * radial);
      float strands = .5 + .5 * snoise(vec3(vArc.x * 19.0 - t * .7,
        across * 13.0 + billow * 2.0, uPlumePhase));
      float wisps = smoothstep(-.25, .75, billow);
      float density = veil * (.035 + wisps * .965) * (.35 + strands * .65);
      float edge = 1.0 - smoothstep(.65, 1.0, abs(across));
      float feet = smoothstep(0.0, .055, vArc.x) * (1.0 - smoothstep(.945, 1.0, vArc.x));
      vec3 color = mix(vec3(.95,.045,.003), vec3(1.0,.36,.035), strands * wisps);
      gl_FragColor = vec4(color, density * edge * feet * (vLife * 1.15 + uActivityEvent * .16));
      #include <logdepthbuf_fragment>
      #include <colorspace_fragment>
    }
  `;
  const regions = [0.38, 1.24, 1.85, 3.42, 4.36, 5.42];
  for (const [index, region] of regions.entries()) {
    const angle = region + (random() - 0.5) * 0.13;
    const normal = new THREE.Vector3(
      Math.cos(angle),
      Math.sin(angle) * 0.8,
      (random() - 0.4) * 0.55,
    ).normalize();
    const tangent = new THREE.Vector3()
      .crossVectors(normal, new THREE.Vector3(0, 0, 1))
      .normalize();
    const binormal = new THREE.Vector3().crossVectors(normal, tangent);
    const spread = 0.08 + random() * 0.075;
    const archHeight = 0.075 + random() * 0.17;
    const phase = index * 1.73 + random();
    const points = [];
    for (let i = 0; i <= 48; i++) {
      const t = (i / 48) * Math.PI;
      const arch = Math.pow(Math.sin(t), 0.9);
      const foot =
        spread * Math.cos(t) + Math.sin(t) * Math.sin(t * 2 + phase) * 0.035;
      points.push(
        normal
          .clone()
          .multiplyScalar(Math.cos(foot))
          .addScaledVector(tangent, Math.sin(foot))
          .multiplyScalar(
            0.995 + archHeight * arch * (0.86 + 0.14 * Math.sin(t * 3 + phase)),
          )
          .addScaledVector(binormal, arch * Math.sin(t * 2 + phase) * 0.032),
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
        uPlumePhase: { value: phase },
        uPlumeWidth: { value: 0.15 + random() * 0.065 },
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
