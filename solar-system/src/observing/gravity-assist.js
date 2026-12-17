import { stage, V, polar, circle, gold, ice } from './stage.js';
import { voyager } from './spacecraft.js';
import {
  VOYAGER_START_MS,
  VOYAGER_END_MS,
  VOYAGER_ENCOUNTERS,
  GRAND_TOUR_BODIES,
  sampleVoyagerTour,
  voyagerStateAt,
} from '../sky-lab/gravity-assist-model.js';
import { arc } from './optics.js';

export async function observation(options) {
  const s = await stage(options, ['sun', ...GRAND_TOUR_BODIES.map((b) => b.id.toLowerCase())]);
  const ship = voyager(),
    tag = s.label('旅行者 2 号', gold);
  s.scene.add(ship);
  const star = s.planet('sun', 0.24);
  const radius = (r) => 0.84 * Math.sqrt(r);
  const project = (a) => polar(radius(a.rAu), a.lon);
  const samples = sampleVoyagerTour(420);
  const route = s.trail(samples.map(project), gold, 0.28, false);
  const comparison = s.trail(
    samples.map((a) => project(a.noAssist)),
    ice,
    0.16,
    false,
  );
  const ghost = s.label('无借力', ice);
  const bodies = GRAND_TOUR_BODIES.map(({ id, radiusAu, name }, i) => ({
    globe: s.planet(id.toLowerCase(), [0.12, 0.32, 0.19, 0.2, 0.21][i]),
    track: s.line(circle(radius(radiusAu)), ice, 0.26),
    label: s.label(name),
  }));
  // Hyperbolic planet-frame diagram. This separate shot has no ephemeris clock.
  const b = 2.45,
    c = 1.1;
  const bend = (t) => V(b * Math.sinh(t), 0, Math.hypot(b, c) - c * Math.cosh(t));
  const extent = 80 / 56;
  const pass = s.trail(
    Array.from({ length: 161 }, (_, i) => bend((i / 80 - 1) * extent)),
    gold,
    0.46,
    false,
  );
  const encounter = VOYAGER_ENCOUNTERS[1];
  return {
    ...s.controls,
    kicker: 'VOYAGER 2  /  1977 – 1990',
    tools: '弹弓实验台',
    steps: ['从地球出发', '掠过木星', '越过海王星'],
    switches: ['大巡游', '木星近景'],
    duration: 24000,
    initial: 1.55,
    draw(p, mode, w, h, dpr) {
      const a = voyagerStateAt(arc(p, VOYAGER_START_MS, encounter.timeMs, VOYAGER_END_MS));
      route.visible = star.visible = comparison.visible = ghost.visible = !mode;
      pass.visible = !!mode;
      const elapsed = (a.timeMs - VOYAGER_START_MS) / (VOYAGER_END_MS - VOYAGER_START_MS);
      route.material.uniforms.head.value = comparison.material.uniforms.head.value = elapsed;
      pass.material.uniforms.head.value = 0.5 + ((p - 1) * 1.4) / (2 * extent);
      ghost.point.copy(project(a.noAssist)).y -= 0.42;
      bodies.forEach(({ globe, label, track }, i) => {
        const b = a.planets[i];
        track.visible = !mode;
        globe.visible = !mode || i === 1;
        label.visible = globe.visible && (w > 600 || i === 1 || i === 4);
        if (i === 1) globe.scale.setScalar(mode ? 1.06 : 0.32);
        globe.position.copy(mode ? V() : polar(radius(b.r), b.lon));
        label.point.copy(globe.position).y += globe.scale.x + 0.26;
      });
      ship.position.copy(mode ? bend((p - 1) * 1.4) : project(a));
      ship.scale.setScalar(mode ? 0.47 : 0.2);
      tag.point.copy(ship.position).y += mode ? 0.84 : 0.65;
      if (!mode && w < 600) tag.point.y += 0.6;
      s.render(
        w,
        h,
        dpr,
        mode ? { height: 8, width: 11, az: -0.14, el: 0.48 } : { height: 11.6, width: 11.8, el: 0.64, az: -0.32 },
      );
      return mode
        ? {
            head: p < 1 ? '接近木星，航向逐渐弯折' : '离开木星，日心速度提高',
            detail: '引力改变相对木星的速度方向。把木星的公转速度加回来，就能看出借力的效果。',
            reading: '1979.07.09',
            note: '木星参考系 · 双曲线原理示意，非任务轨迹 · 拖动旋转',
          }
        : {
            head: a.nearestDays < 40 ? a.nearestEncounter.name : '一条航线，四次行星借力',
            detail: a.year + '　日距 ' + a.rAu.toFixed(2) + ' AU　蓝线显示无借力的对照轨道',
            reading: a.speedKmS.toFixed(1) + ' km/s',
            note: '飞越历元间插值，日心速度近似 · 距离开方压缩，行星与飞船放大 · 拖动旋转',
          };
    },
  };
}
