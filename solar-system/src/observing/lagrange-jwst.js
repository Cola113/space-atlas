import * as T from 'three';
import { stage, V, ice, gold, circle } from './stage.js';
import { webb } from './spacecraft.js';
import {
  sampleJwstHalo,
  jwstHaloStateAt,
  EARTH_UMBRA_LENGTH_KM,
  JWST_HALO_PERIOD_DAYS,
  SUN_EARTH_LAGRANGE,
} from '../sky-lab/lagrange-jwst-model.js';

export async function observation(options) {
  const s = await stage(options, ['earth', 'sun']);
  const earth = s.planet('earth', 0.79);
  const sun = s.planet('sun', 0.43);
  const ship = webb();
  const scale = 3.7e-6;
  const origin = V(-3.1, 0, 0);
  const position = (a) => V(a.xEarthKm, a.zKm, -a.yKm).multiplyScalar(scale).add(origin);
  const ring = s.trail(sampleJwstHalo().points.map(position), ice, 0.32);
  const axis = s.line([origin, V(4, 0, 0)], ice, 0.35);
  const length = scale * EARTH_UMBRA_LENGTH_KM;
  const shadow = new T.Mesh(
    new T.ConeGeometry(0.56, length, 72, 1, true),
    new T.ShaderMaterial({
      transparent: true,
      side: T.FrontSide,
      depthWrite: false,
      vertexShader: `varying float density;
        void main() {
          vec4 p = modelViewMatrix*vec4(position,1.);
          float facing = abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz)));
          density = pow(facing, 1.2)*(1.-uv.y);
          gl_Position = projectionMatrix*p;
        }`,
      fragmentShader: `varying float density;
        void main() {gl_FragColor=vec4(.32,.48,.68,.36*density);}`,
    }),
  );
  shadow.rotation.z = -Math.PI / 2;
  shadow.position.copy(origin).x += length / 2;
  s.scene.add(ship, shadow);
  const tag = s.label('韦布望远镜', gold),
    earthLabel = s.label('地球', ice);
  const orbit = s.line(circle(3.7), ice, 0.46);
  const points = SUN_EARTH_LAGRANGE.map((pt) => {
    const dot = new T.Mesh(new T.SphereGeometry(0.065, 20, 12), new T.MeshBasicMaterial({ color: gold }));
    s.scene.add(dot);
    return { pt, dot, title: s.label(pt.id, gold) };
  });
  return {
    ...s.controls,
    kicker: 'WEBB  /  日地拉格朗日点',
    tools: '拉格朗日实验台',
    steps: ['日地全景', '绕行 L2', '遮阳盾'],
    switches: ['分镜导览', '完整晕轨'],
    initial: 1.8,
    duration: 21000,
    draw(p, mode, w, h, dpr) {
      const wide = !mode && p < 0.5,
        near = !mode && p > 1.5;
      const a = jwstHaloStateAt(p * 0.5 * JWST_HALO_PERIOD_DAYS);
      orbit.visible = sun.visible = wide;
      ship.visible = tag.visible = ring.visible = !wide;
      axis.visible = shadow.visible = !wide && !near;
      ring.material.uniforms.clearance.value = near ? 0.09 : 0;
      earth.position.copy(wide ? V(3.7, 0, 0) : origin);
      earth.scale.setScalar(wide ? 0.2 : 0.64);
      earth.rotation.y = -1.4;
      earthLabel.point.copy(earth.position).y -= wide ? 0.48 : 1;
      s.sun.position.set(-4, 0, 0);
      for (const { pt, dot, title } of points) {
        title.visible = dot.visible = wide || (!near && pt.id === 'L2');
        // Separate the two near-Earth markers in the system-wide diagram only.
        const x = pt.id === 'L1' ? 3.04 : pt.id === 'L2' ? 4.36 : pt.x * 3.7;
        dot.position.copy(wide ? V(x, 0, -pt.y * 3.7) : V(origin.x + scale * a.l2DistKm, 0, 0));
        title.point.copy(dot.position).y += 0.38;
      }
      ring.material.uniforms.head.value = p / 2;
      ship.position.copy(position(a));
      ship.scale.setScalar(near ? 0.95 : 0.32);
      ship.quaternion.setFromUnitVectors(V(-1, 0, 0), V(a.sunDir[0], a.sunDir[2], -a.sunDir[1]));
      tag.point.copy(ship.position).y -= near ? 1.5 : 0.71;
      s.render(
        w,
        h,
        dpr,
        near
          ? { focus: ship.position, el: 0.28, az: 0.55, width: 5.3, height: 6.1 }
          : wide
            ? { el: 0.84, width: 11, height: 11, az: -0.24 }
            : { el: 0.36, az: 0.51, width: 11.5, height: 10, focus: V(0.65, 0, 0) },
      );
      return {
        head: wide
          ? '五个随地球公转的平衡点'
          : near
            ? '遮阳盾朝着太阳，金镜面向深空'
            : '韦布绕着 L2 运行，避开地影',
        detail: wide
          ? 'L1 面向太阳，L2 在地球背日一侧。两点与地球的间距已放大。'
          : '第 ' +
            Math.round(a.day) +
            ' 天　距地球 ' +
            (a.distEarthKm / 1e4).toFixed(1) +
            ' 万公里，单程光时 ' +
            a.lightTimeSec.toFixed(2) +
            ' 秒',
        reading: wide ? 'L1 – L5' : 'L2 · ' + Math.round(a.day) + ' d',
        note: '日地圆型限制性三体模型 · 晕轨为代表性近似，地影横径、天体和望远镜放大 · 拖动旋转',
      };
    },
  };
}
