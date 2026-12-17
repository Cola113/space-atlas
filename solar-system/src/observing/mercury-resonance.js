import { stage, V, gold, ice, circle } from './stage.js';
import {
  mercuryStateAt,
  MERCURY_ORBIT_DAYS as year,
  MERCURY_A_AU as au,
} from '../sky-lab/mercury-resonance-model.js';

export async function observation(options) {
  const s = await stage(options, ['mercury', 'sun']);
  const mercury = s.planet('mercury', 1.6),
    sun = s.planet('sun', 0.38);
  const position = (a) => V(a.xAu, 0, -a.yAu).multiplyScalar(3.5 / au);
  const orbit = s.trail(
    Array.from({ length: 257 }, (_, i) => position(mercuryStateAt((i * year) / 256))),
    ice,
    0.27,
  );
  const equator = s.line(circle(1.01), ice, 0.46, mercury);
  const observer = s.line([V(), V()], gold, 1);
  const location = s.label('东经 90°', gold);
  const sunlight = s.line([V(), V()], gold, 0.58);
  return {
    ...s.controls,
    kicker: 'MERCURY  /  3∶2 自转共振',
    tools: '水星日出实验台',
    initial: 0.78,
    duration: 18000,
    steps: ['第一次升起', '倒退落下', '再次升起'],
    switches: ['赤道近景', '公转全景'],
    note: '水星赤道 · 理想二体，忽略倾角，天体放大 · 金线标出观测点天顶方向 · 拖动旋转',
    draw(p, mode, w, h, dpr) {
      const a = mercuryStateAt(year + (p - 1) * 9, 90);
      const pos = position(a);
      orbit.visible = sun.visible = !!mode;
      orbit.material.uniforms.head.value = a.orbitFraction;
      equator.visible = !mode;
      mercury.position.copy(mode ? pos : V());
      mercury.scale.setScalar(mode ? 0.36 : 1.75);
      mercury.rotation.y = a.spinRad + Math.PI;
      s.sun.position.copy(pos).negate();
      const normal = V(Math.cos(a.observerArrowRad), 0, -Math.sin(a.observerArrowRad));
      const end = normal.multiplyScalar(mercury.scale.x * 1.28).add(mercury.position);
      s.ray(observer, mercury.position, end);
      location.point.copy(end).y += 0.34;
      s.ray(sunlight, mercury.position, mode ? sun.position : s.sun.position.clone().multiplyScalar(3));
      s.render(
        w,
        h,
        dpr,
        mode ? { width: 11, height: 10, el: 0.75 } : { width: 6, height: 7.8, az: 2.6, el: 0.56 },
      );
      return {
        head: a.isRetrograde ? '公转角速度超过自转，太阳开始倒退' : '自转更快，太阳向上升起',
        detail:
          '太阳中心高度 ' +
          a.solarAltDeg.toFixed(2) +
          '°　公转 ' +
          a.omegaOrbDegDay.toFixed(2) +
          '°/天　自转 ' +
          a.omegaRotDegDay.toFixed(2) +
          '°/天',
        reading: '近日点 ' + (a.day - year).toFixed(1) + ' d',
      };
    },
  };
}
