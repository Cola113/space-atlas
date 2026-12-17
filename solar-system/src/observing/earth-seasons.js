import { sampleSeasonYear, seasonStateAt, OBLIQUITY_DEG, SEASONS_DAYS } from '../sky-lab/earth-seasons-model.js';
import { stage, V, polar, ice, gold, circle } from './stage.js';
import { arc } from './optics.js';

export async function observation(options) {
  const s = await stage(options, ['earth', 'sun']);
  const earth = s.planet('earth', 1.75),
    sun = s.planet('sun', 0.53);
  const { milestones, samples } = sampleSeasonYear();
  const axis = s.line([V(0, -1.39), V(0, 1.39)], ice, 0.94, earth);
  const lat = (39.9 * Math.PI) / 180;
  const parallel = s.line(circle(Math.cos(lat) * 1.02), gold, 0.88, earth);
  parallel.position.y = Math.sin(lat) * 1.02;
  const orbit = s.trail(
    samples.map((a) => polar(a.rAu * 3.7, a.earthLonRad)),
    ice,
    0.24,
  );
  const pole = s.label('北极', ice),
    observer = s.label('北京纬度', gold);
  const beam = s.line([V(), V()], gold);
  const tilt = (OBLIQUITY_DEG * Math.PI) / 180;
  return {
    ...s.controls,
    kicker: 'EARTH  /  黄赤交角',
    tools: '四季日照实验台',
    steps: ['近日点', '夏至', '冬至'],
    switches: ['日照近景', '全年公转'],
    initial: 1,
    duration: 19000,
    note: '2026 年星历 · 北京纬度，忽略折射 · 星体放大，固定经线示意 · 拖动旋转',
    draw(p, mode, w, h, dpr) {
      const a = seasonStateAt(
        arc(p, milestones.perihelionDay, milestones.junSolsticeDay, milestones.decSolsticeDay),
      );
      const dec = (a.decDeg * Math.PI) / 180;
      orbit.visible = sun.visible = !!mode;
      orbit.material.uniforms.head.value = a.day / SEASONS_DAYS;
      observer.visible = parallel.visible = !mode;
      earth.scale.setScalar(mode ? 0.56 : 1.78);
      if (mode) {
        earth.position.copy(polar(a.rAu * 3.7, a.earthLonRad));
        earth.rotation.set(-tilt, 0, 0);
        s.sun.position.copy(earth.position).negate();
        s.ray(beam, V(), earth.position);
      } else {
        earth.position.set(0, 0, 0);
        // In this Sun-facing frame the rotation axis tilts towards the incident
        // light by the ephemeris declination. The noon meridian faces left.
        earth.rotation.set(0, 0.9, dec, 'ZYX');
        s.sun.position.set(-1, 0, 0);
        const point = V(-Math.cos(lat - dec), Math.sin(lat - dec), 0).multiplyScalar(1.82);
        observer.point.copy(point).add(V(-1.26, 0.2, 0));
        s.ray(beam, point.clone().add(V(-3.1, 0, 0)), point);
      }
      pole.point.copy(axis.localToWorld(V(0, 1.34, 0)));
      s.render(
        w,
        h,
        dpr,
        mode ? { width: 10.6, height: 10, az: 0.35, el: 0.61 } : { width: 7, height: 8.8, az: -0.39, el: 0.08 },
      );
      return {
        head: a.decDeg > 0 ? '北半球朝向太阳，昼长夜短' : '北半球背向太阳，昼短夜长',
        detail:
          a.dateStr +
          '　北京昼长 ' +
          a.daylightHours.toFixed(1) +
          ' 小时，正午太阳高度 ' +
          a.noonAltDeg.toFixed(1) +
          '°',
        reading: a.rAu.toFixed(3) + ' AU',
      };
    },
  };
}
