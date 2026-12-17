import * as T from 'three';
import { V } from './stage.js';

function part(parent, geometry, color, position, shine = 0.15) {
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      color,
      metalness: shine,
      roughness: 0.38,
      side: T.DoubleSide,
    }),
  );
  mesh.position.copy(position);
  parent.add(mesh);
  return mesh;
}

function strut(group, a, b, r = 0.013, color = 0xb6b2a1) {
  const dir = b.clone().sub(a);
  const bar = part(group, new T.CylinderGeometry(r, r, dir.length(), 8), color, a.clone().lerp(b, 0.5));
  bar.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
}

// Silhouettes for comparing size and orientation, not engineering models.
export function voyager() {
  const ship = new T.Group();
  const profile = Array.from({ length: 24 }, (_, i) => new T.Vector2(i / 24, 0.3 * (i / 24) ** 2));
  part(ship, new T.LatheGeometry(profile, 72), 0xf0ebe1, V());
  part(ship, new T.CylinderGeometry(0.45, 0.45, 0.34, 10), 0x674321, V(0, -0.17, 0));
  for (let i = 0; i < 3; i++) {
    const t = (i * 2 * Math.PI) / 3;
    strut(ship, V(0.76 * Math.cos(t), 0.17, 0.76 * Math.sin(t)), V(0, 0.66, 0), 0.022, 0x222022);
  }
  part(ship, new T.CylinderGeometry(0.1, 0.08, 0.18, 12), 0x47331a, V(0, 0.64, 0));
  for (const sign of [-1, 1]) {
    strut(ship, V(0, -0.17, 0.12), V(1.75 * sign, -0.35, 0), 0.036);
    strut(ship, V(0, -0.17, -0.12), V(1.75 * sign, -0.35, 0), 0.036);
    part(ship, new T.BoxGeometry(0.45, 0.34, 0.36), 0xc99859, V(1.62 * sign, -0.35, 0));
    strut(ship, V(0, -0.3, 0), V(sign * 0.64, -1.65, 0.3), 0.015);
  }
  ship.rotation.set(1, 0.1, -0.75);
  return ship;
}

export function webb() {
  const ship = new T.Group();
  // Five offset, faceted shield layers in the YZ plane. Sunward is local -X.
  for (let i = 0; i < 5; i++) {
    const rim = [
      V(0, 0, 1.65),
      V(0, 1, 0.32),
      V(0, 0.76, -0.86),
      V(0, 0, -1.46),
      V(0, -0.76, -0.86),
      V(0, -1, 0.32),
    ];
    const points = [];
    rim.forEach((v, j) => points.push(V(-0.12, 0, 0), v, rim[(j + 1) % rim.length]));
    const geo = new T.BufferGeometry().setFromPoints(points);
    geo.computeVertexNormals();
    const shield = part(ship, geo, i % 2 ? 0x9992a5 : 0xe1dfea, V(i * 0.048, 0, 0), 0.32);
    shield.material.emissive.setHex(i % 2 ? 0x191524 : 0x433d45);
    for (let j = 0; j < rim.length; j++) {
      const shift = V(i * 0.048, 0, 0);
      strut(ship, shift.clone().add(rim[j]), shift.add(rim[(j + 1) % rim.length]), 0.008, 0xd6c5aa);
    }
  }
  part(ship, new T.BoxGeometry(0.4, 0.54, 0.7), 0x57493b, V(0.29, 0, 0));
  const mirror = new T.Group();
  ship.add(mirror);
  mirror.position.set(0.96, 0, -0.22);
  for (let q = -2; q <= 2; q++)
    for (let r = -2; r <= 2; r++) {
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) > 2 || (!q && !r)) continue;
      const x = 0.237 * Math.sqrt(3) * (q + r / 2),
        y = 0.237 * 1.5 * r;
      const hex = part(
        mirror,
        new T.CylinderGeometry(0.232, 0.232, 0.048, 6),
        0xffbb43,
        V(x, y, -0.08 * (x * x + y * y)),
        0.24,
      );
      hex.rotation.set(Math.PI / 2 - y * 0.17, x * 0.17, 0, 'YXZ');
      // A grazing reflection across the segmented primary, including the
      // reflection break at each facet. Exposure is illustrative.
      hex.material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        vec3 r=reflect(-normalize(vViewPosition),normal);
        float stripe=smoothstep(.18,.22,r.y+.34*r.x);
        float sheen=pow(max(0.,dot(r,normalize(vec3(-.8,.35,.6)))),8.);
        outgoingLight=vec3(1.,.44,.055)*(.31+.32*r.x+.46*stripe+.43*sheen)
          +vec3(1.,.8,.38)*pow(sheen,3.)+outgoingLight*.4;
        #include <opaque_fragment>
      `,
        );
      };
    }
  const secondary = V(0, 0, 1.19);
  for (const base of [V(0.71, 0.36, 0), V(-0.71, 0.36, 0), V(0, -0.82, 0)])
    strut(mirror, base, secondary, 0.017, 0x333031);
  part(mirror, new T.CylinderGeometry(0.11, 0.11, 0.1, 12), 0x332d2b, secondary).rotation.x = Math.PI / 2;
  return ship;
}
