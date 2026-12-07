import * as THREE from 'three';

// Analytical sky-dome renderer for Haumea's own equatorial water-ice ring
// (Ortiz et al. 2017: radius ~2287 km, width ~70 km, tau ~0.5) seen from Haumea's
// mid-latitude surface. Computes exact ray-ring-plane intersection and real triaxial
// ellipsoidal body shadow (1161 x 852 x 513 km) in Haumea body-fixed coordinates.

const HAUMEA_RING_INNER_KM = 2246.0;
const HAUMEA_RING_OUTER_KM = 2328.0;
const HAUMEA_SEMI_AXES_KM = new THREE.Vector3(1161.0, 852.0, 513.0);

export function createHaumeaSurfaceRing({ site, scene, depthRange }) {
  const lat = THREE.MathUtils.degToRad(site.latitude);
  const lon = THREE.MathUtils.degToRad(site.longitude);
  const rObs = site.radiusKm + 0.00165;

  // Observer position and local ENU basis expressed in Haumea body-fixed axes (X=prime, Y=east90, Z=north).
  const upBody = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)).normalize();
  const eastBody = new THREE.Vector3(-Math.sin(lon), Math.cos(lon), 0).normalize();
  const northBody = new THREE.Vector3().crossVectors(upBody, eastBody).normalize();
  const obsBody = upBody.clone().multiplyScalar(rObs);

  const uniforms = {
    uObsBody: { value: obsBody },
    uEastBody: { value: eastBody },
    uUpBody: { value: upBody },
    uNorthBody: { value: northBody },
    uSunBody: { value: new THREE.Vector3(1, 0, 0) },
    uSkyDepthRange: depthRange,
    uHalfAxes: { value: HAUMEA_SEMI_AXES_KM.clone() },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      varying vec3 vViewDir;
      void main() {
        vLocalDir = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uObsBody;
      uniform vec3 uEastBody;
      uniform vec3 uUpBody;
      uniform vec3 uNorthBody;
      uniform vec3 uSunBody;
      uniform vec2 uSkyDepthRange;
      uniform vec3 uHalfAxes;
      varying vec3 vLocalDir;
      varying vec3 vViewDir;

      const float R_IN = ${HAUMEA_RING_INNER_KM.toFixed(1)};
      const float R_OUT = ${HAUMEA_RING_OUTER_KM.toFixed(1)};

      float hHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 19.19);
        return fract(p.x * p.y);
      }
      float hNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hHash(i), hHash(i + vec2(1.0, 0.0)), f.x),
          mix(hHash(i + vec2(0.0, 1.0)), hHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec3 rdLocal = normalize(vLocalDir);
        // Convert local Three.js sky ray (+X east, +Y up, -Z north) to Haumea body-fixed direction.
        vec3 rdBody = rdLocal.x * uEastBody + rdLocal.y * uUpBody - rdLocal.z * uNorthBody;
        if (abs(rdBody.z) < 1e-6) discard;
        float t = -uObsBody.z / rdBody.z;
        if (t <= 10.0) discard;

        vec3 hit = uObsBody + t * rdBody;
        float r = length(hit.xy);
        // Smooth analytic anti-aliasing over the 82 km band (core 70 km + faint 6 km icy aprons).
        float feather = max(2.4, t * 0.0012);
        float inBand = smoothstep(R_IN - feather, R_IN + feather, r) * (1.0 - smoothstep(R_OUT - feather, R_OUT + feather, r));
        if (inBand < 0.002) discard;

        // Structured crystalline water-ice ringlets: bright dense inner core, slender Cassini-like
        // resonance division, delicate outer ringlet, and shimmering icy dust aprons.
        float radialNorm = clamp((r - R_IN) / (R_OUT - R_IN), 0.0, 1.0);
        float angle = atan(hit.y, hit.x);
        float coreBand = exp(-pow((radialNorm - 0.44) / 0.24, 2.0));
        float outerRinglet = exp(-pow((radialNorm - 0.80) / 0.075, 2.0)) * 0.72;
        float innerRinglet = exp(-pow((radialNorm - 0.16) / 0.065, 2.0)) * 0.48;
        float division = 1.0 - 0.58 * exp(-pow((radialNorm - 0.67) / 0.042, 2.0));
        float fineWaves = 0.84 + 0.16 * sin(radialNorm * 38.0) + 0.09 * cos(radialNorm * 82.0 + 0.8);
        float dustApron = 0.18 * smoothstep(0.0, 0.16, radialNorm) * (1.0 - smoothstep(0.84, 1.0, radialNorm));

        // Crystalline water-ice particle glint along the azimuth (like sunlit snow crystals in vacuum).
        float grain = 0.88 + 0.22 * hNoise(vec2(radialNorm * 44.0, angle * 180.0));
        float glint = pow(clamp(hHash(vec2(floor(radialNorm * 110.0), floor(angle * 420.0))), 0.0, 1.0), 12.0) * 0.75;
        float tau = 0.56 * ((coreBand + outerRinglet + innerRinglet) * division * fineWaves + dustApron) * grain;

        // Exact ray-triaxial-ellipsoid shadow cast by Haumea (1161 x 852 x 513 km) onto its ring.
        vec3 sunB = normalize(uSunBody);
        vec3 pS = hit / uHalfAxes;
        vec3 dS = sunB / uHalfAxes;
        float aQ = dot(dS, dS);
        float bQ = dot(pS, dS);
        float cQ = dot(pS, pS) - 1.0;
        float shadow = 1.0;
        if (bQ < 0.0) {
          float disc = bQ * bQ - aQ * cQ;
          // Crisp penumbra edge (~0.025 scaled radius units) so the shadow bite reads sharply.
          shadow = 1.0 - smoothstep(-0.018, 0.026, disc / max(aQ, 1e-4));
        }

        // High-albedo crystalline water-ice photometry (strong icy backscatter + delicate frost-blue tint).
        vec3 toObs = normalize(-rdBody);
        float cosAlpha = dot(toObs, sunB);
        float mu = max(abs(rdBody.z), 0.04);
        float mu0 = max(abs(sunB.z), 0.04);
        float phase = 0.68 + 0.34 * (0.5 + 0.5 * cosAlpha) + 0.45 * pow(max(cosAlpha, 0.0), 8.0);
        float slab = 1.0 - exp(-tau / mu);
        float lit = mix(0.016, 1.0, shadow) * clamp(0.50 + 0.78 * mu0 / (mu + mu0), 0.40, 1.24);

        vec3 iceCol = mix(vec3(0.76, 0.88, 1.00), vec3(0.98, 0.995, 1.00), clamp(coreBand * 0.65 + outerRinglet * 0.35, 0.0, 1.0));
        vec3 colour = iceCol * (0.98 * phase * lit + glint * shadow * 0.85);
        float alpha = clamp(inBand * slab * (0.64 + 0.32 * shadow), 0.0, 0.94);
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(colour, alpha);
        float viewZKm = t * max(-normalize(vViewDir).z, 1e-4);
        gl_FragDepth = 0.91 + 0.08 * clamp(log(max(uSkyDepthRange.x, viewZKm) / uSkyDepthRange.x) / uSkyDepthRange.y, 0.0, 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(650, 64, 36), material);
  mesh.name = 'sky-haumea-ring';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);

  return {
    mesh,
    update(frame) {
      const sunLocal = frame.targets.Sun.direction;
      uniforms.uSunBody.value
        .copy(eastBody).multiplyScalar(sunLocal.x)
        .addScaledVector(upBody, sunLocal.y)
        .addScaledVector(northBody, -sunLocal.z)
        .normalize();
    },
  };
}
