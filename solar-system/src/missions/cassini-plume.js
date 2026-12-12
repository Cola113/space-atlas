import * as THREE from 'three';
import { JETS, jetBasis } from './cassini-geometry.js';

// A display layer, not the INMS data. Each sample lives in the scene at its
// own depth. Its phase is a pure function of the scrubbed clock, not of FPS.
export function createIceCurtains(radii, compact) {
  let seed = 462015;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const xyz = [], rays = [], attributes = [];
  for (const source of JETS) {
    const { origin, axis, across, along } = jetBasis(radii,source);
    for (let i=0; i<(compact ? 1850 : 3600); i++) {
      const group = random(), grain = group < .24, core = group > .66;
      const phi = 2*Math.PI*random();
      const spread = Math.sqrt(-Math.log(.001 + random()*.999))*(core ? .044 : .23);
      const direction = axis.clone().addScaledVector(across,spread*Math.cos(phi))
        .addScaledVector(along,spread*Math.sin(phi)).normalize();
      xyz.push(...origin.toArray());
      rays.push(...direction.toArray());
      // Initial phase, drift, display width, luminous weight.
      attributes.push(random(), .00065 + random()*.00145, grain ? 0 : (core ? .53 : .86)*(.6 + random()),
        (.36+random()*.64)*(grain ? .54 : core ? .84 : 1)*(compact ? 1.45 : 1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('direction',new THREE.Float32BufferAttribute(rays,3));
  geometry.setAttribute('aSeed',new THREE.Float32BufferAttribute(attributes,4));
  const material = new THREE.ShaderMaterial({
    // Accumulate optical layers as 1 − Π(1 − contribution). Unlike simple
    // additive blending this preserves structure at high phase angle, does
    // not clip bright stacks to hard white, and needs no sorting/readback.
    transparent:true, depthWrite:false, toneMapped:false,
    blending:THREE.CustomBlending, blendSrc:THREE.OneMinusDstColorFactor,
    blendDst:THREE.OneFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor,
    uniforms:{
      sun:{value:new THREE.Vector3()}, time:{value:0}, aid:{value:1}, pixels:{value:1},
      radii:{value:new THREE.Vector3(radii[0],radii[2],radii[1])},
    },
    vertexShader:`
      attribute vec3 direction;
      attribute vec4 aSeed;
      uniform float time, pixels, aid;
      uniform vec3 sun, radii;
      varying vec3 color;
      void main(){
        float p = fract(aSeed.x + time*aSeed.y);
        float h = p*260.;
        vec3 world = position + direction*h;
        vec4 eye = modelViewMatrix * vec4(world,1.);
        gl_Position=projectionMatrix*eye;
        // Test a ray to the Sun against the triaxial moon. The dark troughs
        // remain dark; only high particles may emerge into direct light.
        vec3 u = world/radii, ray = normalize(sun/radii);
        float clearance = length(u-ray*min(0.,dot(u,ray)));
        float direct = smoothstep(.998,1.006,clearance);
        float phase = max(dot(normalize(world-cameraPosition),sun),0.);
        float scatter = mix(.025+.35*aid, .63+.63*pow(phase,4.), direct);
        float fade = smoothstep(0.,.025,p)*pow(1.-p,2.85);
        float scale = pixels * projectionMatrix[1][1] * .5 / max(-eye.z,1.);
        bool grain = aSeed.z == 0.;
        float diameter = grain ? clamp(.45*scale,.82,3.)
             : clamp((3.9+.235*h)*aSeed.z*scale,1.70,78.);
        gl_PointSize = diameter;
        float luminance = aSeed.w*fade*scatter*(grain ? 1.44 : .089);
        if (!grain) luminance *= clamp(2./sqrt(max(scale,.35)),.6,1.5);
        color = mix(vec3(.39,.72,1.),vec3(.64,.84,1.),direct)*luminance;
      }`,
    fragmentShader:`
      varying vec3 color;
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        float r2=dot(d,d);
        if(r2>1.) discard;
        float a=exp(-4.8*r2)*(1.-r2);
        gl_FragColor=vec4(color*a,1.);
      }`,
  });
  const points = new THREE.Points(geometry,material);
  points.frustumCulled=false;
  points.renderOrder=3;
  return points;
}
