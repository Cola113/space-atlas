import { Matrix4 } from 'three';
import { LIBRATION_START_MS, LIBRATION_END_MS, librationAt } from '../sky-lab/lunar-libration-model.js';
import { stage, V, ice, gold } from './stage.js';
import { date } from './optics.js';

export async function observation(options) {
  const s = await stage(options, ['moon']);
  const moon = s.planet('moon', 1);
  const features = [s.label('危海', ice), s.label('格里马尔迪坑', gold)];
  const marks = features.map((_, i) => s.line([V(), V()], i ? gold : ice));
  return {
    ...s.controls,
    kicker: 'MOON  /  光学天平动',
    tools: '天平动实验台',
    initial: 0.55,
    duration: 18000,
    steps: ['月初', '半月', '四周后'],
    switches: ['补光辨认月海', '月相光照'],
    note: '地心视向 · 拖动自由环视，复位回到地球方向 · IAU 姿态，未计微小物理天平动',
    draw(p, mode, w, h, dpr) {
      const t = LIBRATION_START_MS + p * 0.5 * (LIBRATION_END_MS - LIBRATION_START_MS);
      const a = librationAt(t);
      // Geographic axes in the north-up telescope frame. Sphere UV longitude
      // increases from +X towards -Z. Screen axes in the model point left/down.
      const axis = (k) => V(-a.matrix[k], -a.matrix[k + 1], a.matrix[k + 2]);
      moon.setRotationFromMatrix(new Matrix4().makeBasis(axis(0), axis(6), axis(3).negate()));
      moon.scale.setScalar((1.96 * a.angularDiameterArcmin) / 32);
      s.sun.position.copy(mode ? V(-a.light[0], -a.light[1], a.light[2]) : V(-0.32, 0.24, 1));
      s.fill.intensity = mode ? 0.055 : 0.38;
      s.rim.intensity = 0;
      for (const [i, tag] of features.entries()) {
        const f = a.features[i];
        const pin = V(-f.x, -f.y, f.z).multiplyScalar(moon.scale.x);
        tag.point.copy(pin).multiplyScalar(1.36);
        s.ray(marks[i], pin, tag.point.clone().lerp(pin, 0.34));
      }
      s.render(w, h, dpr, { width: 6.6, height: 7.7, az: 0, el: 0 });
      return {
        head: '看月海离边缘还有多远',
        reading: a.angularDiameterArcmin.toFixed(1) + '′',
        detail:
          date(t) +
          '　地心所见天平动　经度 ' +
          a.librationLonDeg.toFixed(1) +
          '°　纬度 ' +
          a.librationLatDeg.toFixed(1) +
          '°',
      };
    },
  };
}
