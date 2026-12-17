import * as T from 'three';

// The grain is fixed in the orbital plane. Pausing, seeking and sharing the
// same instant should always produce the same exposure.
const grain = `
  float gaussian(float x) { return exp(-x*x); }
  float hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031,.103,.0973));
    q += dot(q,q.yzx + 33.33);
    return fract((q.x + q.y)*q.z);
  }
  float dust(vec2 p,float unit) {
    vec2 grid = p * unit;
    vec2 cell = floor(grid);
    vec2 offset = vec2(hash(cell+5.),hash(cell-3.))-.5;
    vec2 diff = fract(grid)-.5-.72*offset;
    float pixel = max(length(fwidth(grid))*.48,.055);
    return pow(hash(cell),4.) * gaussian(length(diff)/(pixel*.85+.01)) * min(1.,.32/pixel);
  }
`;

const exposure = {
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  side: T.DoubleSide,
  forceSinglePass: true,
};

// An extruded strip follows the sampled 3D path. Offset its edges in screen
// space, so the soft core remains readable when the camera or DPR changes.
const pathVertex = `
  attribute vec3 direction;
  uniform vec2 viewport;
  uniform float dpr;
  varying float distancePx;
  varying float sampleTime;
  void main() {
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(position,1.);
    vec4 tangent = projectionMatrix * modelViewMatrix * vec4(direction,0.);
    vec2 projected = (tangent.xy * clip.w - clip.xy * tangent.w) * viewport;
    vec2 normal = vec2(-projected.y, projected.x) / max(length(projected), 1e-7);
    #ifdef TRAIL
      distancePx = uv.y * 34.;
    #else
      distancePx = uv.y * 5.;
    #endif
    clip.xy += normal * distancePx * (2.*dpr/viewport) * clip.w;
    gl_Position = clip;
    sampleTime = uv.x;
  }
`;

const pathFragment = `
  uniform float head, span, strength, clearance;
  uniform vec3 tint;
  varying float distancePx;
  varying float sampleTime;
  ${grain}
  void main() {
    float d = distancePx;
    float core = gaussian(d/.86);
    float stroke = gaussian(d/2.5);
    vec3 light = tint * strength * (.75*core + .075*stroke);
    #ifdef TRAIL
      float lag = head-sampleTime;
      #ifdef LOOP
        lag = fract(lag);
      #endif
      float fade = pow(max(1.-max(lag,0.)/span,0.),1.35) * smoothstep(0.,.014,lag);
      float halo = gaussian(d/8.);
      float haze = gaussian(d/20.);
      vec2 grainPos = vec2(sampleTime*29.,d*.019);
      float grains = dust(grainPos,12.)+.56*dust(grainPos+8.,27.);
      vec3 white = mix(tint,vec3(1.),.62);
      light += fade * (white*(1.18*core+.18*stroke) +
        tint*(.39*stroke+.32*halo+.096*haze+grains*halo));
      #ifdef LOOP
        // Keep enlarged spacecraft clear of both the incoming and outgoing path.
        if (clearance > 0.) light *= smoothstep(clearance,clearance+.04,min(lag,1.-lag));
      #endif
    #endif
    gl_FragColor = vec4(light,1.);
  }
`;

// Every sample has a vertex on each side of the centreline. A single time
// coordinate drives both an open flyby and a periodic orbit, including rewind.
export function lightPath(points, color, opacity, parent, { span = 0, loop = false } = {}) {
  const geometry = new T.BufferGeometry();
  const count = points.length;
  const position = new T.BufferAttribute(new Float32Array(count * 6), 3);
  const direction = new T.BufferAttribute(new Float32Array(count * 6), 3);
  const uv = new T.BufferAttribute(new Float32Array(count * 4), 2);
  const indices = [];
  const tangent = new T.Vector3();
  points.forEach((point, i) => {
    const a = i * 2;
    const prev = points[i - 1] ?? (loop ? points[count - 2] : point);
    const next = points[i + 1] ?? (loop ? points[1] : point);
    tangent.subVectors(next, prev).normalize();
    for (let j = 0; j < 2; j++) {
      position.setXYZ(a + j, ...point);
      direction.setXYZ(a + j, ...tangent);
      uv.setXY(a + j, i / (count - 1), j * 2 - 1);
    }
    if (i) indices.push(a - 2, a - 1, a, a, a - 1, a + 1);
  });
  geometry.setAttribute('position', position);
  geometry.setAttribute('direction', direction);
  geometry.setAttribute('uv', uv);
  geometry.setIndex(indices);
  const material = new T.ShaderMaterial({
    ...exposure,
    defines: { TRAIL: span > 0, LOOP: loop },
    uniforms: {
      viewport: { value: new T.Vector2() },
      dpr: { value: 1 },
      tint: { value: new T.Color(color).convertLinearToSRGB() },
      strength: { value: opacity },
      head: { value: 0 },
      span: { value: span },
      clearance: { value: 0 },
    },
    vertexShader: pathVertex,
    fragmentShader: pathFragment,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(material.uniforms.viewport.value);
    material.uniforms.dpr.value = renderer.getPixelRatio();
  };
  parent.add(mesh);
  return mesh;
}

export function setRay(track, a, b) {
  const { position, direction } = track.geometry.attributes;
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z;
  for (let i = 0; i < 4; i++) {
    position.setXYZ(i, ...(i < 2 ? a : b));
    direction.setXYZ(i, dx, dy, dz);
  }
  position.needsUpdate = direction.needsUpdate = true;
  track.geometry.computeBoundingSphere();
}

// Project each point from the solar focus onto the ellipse. Convert eccentric
// anomaly to mean anomaly so the light front and body use the same time even
// near perihelion on Halley's highly eccentric orbit.
export function sweptLight(scene, radius, eccentricity, duration) {
  const material = new T.ShaderMaterial({
    ...exposure,
    uniforms: {
      radius: { value: radius },
      ecc: { value: eccentricity },
      duration: { value: duration },
      head: { value: 0 },
      dpr: { value: 1 },
    },
    vertexShader: `
      varying vec2 pos;
      void main() {
        pos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 pos;
      uniform float radius, ecc, duration, head, dpr;
      ${grain}
      void main() {
        vec2 local = pos-vec2(radius*ecc,0.);
        float r = max(1e-5,(length(local)+ecc*local.x)/(radius*(1.-ecc*ecc)));
        vec2 boundary = local/(r*radius)+vec2(ecc,0.);
        float E = atan(boundary.y/sqrt(1.-ecc*ecc),boundary.x);
        float phase = (E-ecc*sin(E))/6.28318530718;
        float px = max(.00001,length(vec2(dFdx(r),dFdy(r)))*dpr);
        float d = (r-1.)/px;
        float core = gaussian(d/.86);
        float stroke = gaussian(d/2.5);
        float halo = gaussian(d/8.);
        float haze = gaussian(d/20.);
        float radial = clamp(r,0.,1.);
        float visibility = 1.-smoothstep(.8,2.8,px*radius);
        bool nearSide = abs(phase)<.25;
        float t = (nearSide?phase:phase-sign(phase)*.5)/duration+.5;
        float delta = head-t;
        // Bound derivatives across the wrap between the two disjoint sectors.
        float dw = clamp(fwidth(t)*dpr,.0001,.045);
        float inside = smoothstep(-dw,dw,t)*(1.-smoothstep(1.-dw,1.+dw,t));
        float swept = inside*smoothstep(-dw,dw,delta);
        float sector = (1.-smoothstep(-.7,.7,d))*step(abs(t-.5),.68);
        vec3 col = nearSide?vec3(1.,.56,.207):vec3(.24,.68,1.);
        vec3 white = mix(col,vec3(1.),.46);
        float edge = gaussian(min(abs(t),abs(t-1.))/dw);
        float slit = gaussian(delta/dw);
        float front = gaussian(delta/(dw*5.));
        float falloff = exp(-max(delta,0.)*3.8);
        float power = swept*(.44+.56*falloff);
        float grains = dust(pos,11.)+.62*dust(pos+12.,22.);
        float history = (.19+.81*falloff)*swept;
        float softness = smoothstep(.02,.38,radial);
        float pattern = .5+.5*sin(t*329.+2.1*sin(t*113.));
        float mist = inside*.016+swept*(.035+.106*pow(radial,5.)+(.135+.038*pattern)*falloff);
        float dots = grains*(.09*inside+.7*swept);
        vec3 light = sector*softness*(col*(mist+dots+front*.16+edge*.12)+white*slit*.57);
        light += vec3(.59,.7,.91)*(.32*core+.029*stroke);
        light += col*((.10*inside+.38*swept)*core+(.1*inside+.5*power)*stroke+(.39*halo+.17*haze)*history);
        light += white*core*(.65*inside+.76*swept)+col*grains*halo*history;
        gl_FragColor = vec4(light,visibility);
      }`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(radius * 2.9, radius * 2.9), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.onBeforeRender = (renderer) => {
    material.uniforms.dpr.value = renderer.getPixelRatio();
  };
  scene.add(mesh);
  return mesh;
}
