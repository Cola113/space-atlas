import * as THREE from 'three';
import { createGalaxyVolume } from './galaxy-volume.js';
import { starAppearance } from './sky-coordinates.js';
import { BUBBLE_RADIUS_LY, SUN_RADIUS_LY } from './galaxy-catalog.js';

// Schematic logarithmic arms. Arm phase, pitch, widths and light distribution
// are illustration parameters, never catalogue entries or measurement anchors.
const bar = .42;
const pitch = 3.5;
function angleAt(r, arm) {
  return bar + arm * Math.PI / 2 - pitch * Math.log(r / 12000);
}

export function makeGalaxyField(renderer, scene, targets, compact) {
  let seed = 17011;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(rand() * 2 * Math.PI);
  const clouds = [];
  const center = targets[1].pos;
  const volume = createGalaxyVolume(renderer, scene, center, bar, pitch, compact);
  const positions = [], colors = [], sizes = [];
  function dot(x,y,z, rgb, size, energy) {
    positions.push(x,y,z);
    for (const c of rgb) colors.push(c * energy);
    sizes.push(size);
  }
  function flush(local) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('tint', new THREE.Float32BufferAttribute(colors,3));
    geo.setAttribute('diameter', new THREE.Float32BufferAttribute(sizes,1));
    positions.length = colors.length = sizes.length = 0;
    const uniforms = {
      pixelRatio: { value: 1 }, exposure: { value: 1 },
      diskCenter: { value: center }, density: { value: volume.density },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      vertexShader: `
        attribute vec3 tint;
        attribute float diameter;
        uniform float pixelRatio, exposure;
        uniform vec3 diskCenter;
        uniform sampler2D density;
        varying vec3 light;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.);
          gl_Position = projectionMatrix * mv;
          float d = max(0.01, -mv.z);
          ${local ? `
            float size = clamp(diameter * sqrt(48. / d), 1.6, 58.);
            light = tint * exposure * clamp(2.2 * diameter / sqrt(d), .12, 1.);
          ` : `
            float size = diameter * clamp(sqrt(110000. / d), .55, 1.65);
            // Attenuate unresolved associations under the same midplane as the volume.
            vec3 eye = (cameraPosition - diskCenter) * .001;
            vec3 p = (position - diskCenter) * .001;
            vec3 dir = normalize(eye-p);
            float slope = max(.045, abs(dir.y));
            float h = p.y - .028*p.x*smoothstep(23.,53.,length(p.xz));
            float side = dir.y > 0. ? h : -h;
            vec2 intercept = p.xz + dir.xz*max(0.,-side)/slope;
            float lane = textureLod(density,intercept/124.+.5,1.).b;
            float column = (.055+lane*.82) * (1.-.91*tanh(side*3.5)) / slope;
            vec3 extinct = exp(-column * vec3(.68,.86,1.07));
            float fade = smoothstep(200., 6000., d) * mix(.32,1.,smoothstep(.01,.5,slope));
            light = tint * extinct * exposure * fade;
          `}
          gl_PointSize = max(1., size * pixelRatio);
        }`,
      fragmentShader: `
        varying vec3 light;
        void main() {
          vec2 xy = gl_PointCoord * 2. - 1.;
          float r2 = dot(xy, xy);
          if (r2 > 1.) discard;
          float f = ${local ? '1.6 * exp(-48. * r2) + .24 * exp(-5. * r2)' : 'exp(-7. * r2) + .38 * exp(-26. * r2)'};
          gl_FragColor = vec4(light * f, 1.);
        }`,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    clouds.push(points);
    scene.add(points);
  }
  const warm = [1,.66,.39], ice = [.43,.68,1], pearl = [.95,.9,1], pink = [1,.32,.48];
  const density = compact ? .6 : 1;
  function dust(x,y,z,c, k) {
    // Outer disk warp, in ly. This affects illustrative light only.
    y += .028 * x * THREE.MathUtils.smoothstep(Math.hypot(x,z),23000,53000);
    const fog = rand() < .045;
    const size = fog ? 5 + 14 * rand() : 1.65 + rand() ** 6 * 3.35;
    const power = fog ? .026 : .085 + .79 * rand() ** 7;
    dot(center.x + x, center.y + y, center.z + z, c, size, k * power / density);
  }

  // Central bar, old stellar bulge and exponential background disk.
  for (let i = 0; i < 44000 * density; i++) {
    const bulge = rand() < .45;
    const spread = bulge ? 2400 * rand() + 550 : 7200;
    const x = normal() * spread, z = normal() * (bulge ? spread : 1950);
    dust(x * Math.cos(bar) - z * Math.sin(bar), normal() * 1220,
      x * Math.sin(bar) + z * Math.cos(bar), rand() < .85 ? warm : pearl, bulge ? .10 : .38);
  }
  for (let i = 0; i < 48000 * density; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 52000;
    dust(r * Math.cos(a), normal() * 1050, r * Math.sin(a),
      rand() < .55 ? warm : pearl, 1.25 * (1 - r / 54000));
  }
  // Alternating prominent and faint arms with correlated stellar associations.
  for (let arm = 0; arm <= 4; arm++) {
    const spur = arm === 4;
    const clusters = spur ? 180 : arm % 2 ? 480 : 880;
    for (let i = 0; i < clusters; i++) {
      const r = spur ? SUN_RADIUS_LY + normal() * 1500 : 11000 + rand() * 38500;
      const a = (spur ? Math.PI - pitch * Math.log(r / SUN_RADIUS_LY) : angleAt(r,arm)) + normal() * .082;
      const width = 55 + rand() ** 2 * 2050;
      const type = rand();
      const tint = type < .088 ? pink : type < .4 ? pearl : ice;
      const weight = (spur ? .86 : 1.18) * (1 - THREE.MathUtils.smoothstep(r, 32500, 51000)) * (.45 + rand() * 1.45);
      // A few compact H II regions within the wider young star associations.
      if (type < .088 && width < 760) {
        const x = Math.cos(a)*r+center.x, z = Math.sin(a)*r+center.z;
        const y = center.y + normal()*92 + .028 * (x-center.x) * THREE.MathUtils.smoothstep(r,23000,53000);
        dot(x,y,z,pink,12,weight*.62);
        dot(x,y,z,pearl,3.4,weight*1.15);
      }
      for (let j = 0; j < 46 * density; j++) {
        const t = a + normal() * width * 2.8 / r;
        const radius = r * Math.exp((a - t) / pitch) + normal() * width;
        dust(Math.cos(t) * radius, normal() * (64 + width * .26), Math.sin(t) * radius, tint, weight);
      }
    }
  }
  flush(false);

  // Only these points have physical positions. V-band luminosity is compressed
  // and capped to keep nearby red dwarfs visible; deep-sky markers are symbolic.
  for (const t of targets) {
    const rgb = starAppearance(1, t.bv).colour;
    const size = t.mag == null ? 56 : THREE.MathUtils.clamp(13 * 10 ** ((4.85 - t.mag) * .043), 4, 45);
    dot(t.pos.x,t.pos.y,t.pos.z,rgb, size, t.label ? 1.55 : .8);
  }
  flush(true);

  const bubble = new THREE.Group();
  const lineMat = new THREE.LineBasicMaterial({ color: 0x72cbea, transparent: true, depthWrite: false });
  for (let i = 0; i < 3; i++) {
    const pts = Array.from({length: 160}, (_,n) => {
      const a = n / 80 * Math.PI;
      return new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(BUBBLE_RADIUS_LY);
    });
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), lineMat);
    if (i === 1) line.rotation.x = Math.PI / 2;
    if (i === 2) line.rotation.z = Math.PI / 2;
    bubble.add(line);
  }
  scene.add(bubble);
  const labels = [
    ['中央棒', 8900, bar], ['盾牌－半人马臂', 20000, angleAt(20000,2)],
    ['英仙臂', 36500, angleAt(36500,0)], ['人马臂', 22200, angleAt(22200,3)],
    ['猎户支臂', SUN_RADIUS_LY - 2100, Math.PI + .29],
  ].map(([name, r, a]) => ({ name, pos: center.clone().add(new THREE.Vector3(r*Math.cos(a),0,r*Math.sin(a))) }));
  return {
    labels,
    dispose: volume.dispose,
    update(camera, distance, pixelRatio, height, moving, clean) {
      const wide = THREE.MathUtils.smoothstep(Math.log(distance), Math.log(1200), Math.log(42000));
      volume.update(camera,wide,moving);
      for (const c of clouds) c.material.uniforms.pixelRatio.value = pixelRatio;
      // At a fixed FOV a smaller viewport concentrates the same particles into fewer pixels.
      const screen = THREE.MathUtils.clamp(height / 850, .4, 1);
      clouds[0].material.uniforms.pixelRatio.value *= Math.sqrt(screen);
      clouds[0].material.uniforms.exposure.value = (.056 + wide * .4) * screen
        * THREE.MathUtils.clamp(renderer.domElement.clientWidth / (height*1.12),.62,1.0);
      clouds[1].material.uniforms.pixelRatio.value *= Math.sqrt(screen);
      clouds[1].material.uniforms.exposure.value = 1 - THREE.MathUtils.smoothstep(distance, 3000, 15000);
      clouds[1].visible = distance < 15000;
      bubble.visible = !clean && distance > 220 && distance < 6800;
      lineMat.opacity = .28 * THREE.MathUtils.smoothstep(distance,220,800) * (1-THREE.MathUtils.smoothstep(distance,3200,6800));
    },
  };
}
