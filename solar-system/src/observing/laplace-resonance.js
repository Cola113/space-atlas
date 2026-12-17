import {
  LAPLACE_START_MS,
  LAPLACE_SPAN_DAYS,
  laplaceStateAt,
  sampleLaplaceCycle,
  GALILEAN_META,
} from '../sky-lab/laplace-resonance-model.js';
import { stage, V, circle } from './stage.js';
import { arc } from './optics.js';

export async function observation(options) {
  const meta = GALILEAN_META.slice(0, 3);
  const s = await stage(options, ['jupiter', ...meta.map((m) => m.id)]);
  const jupiter = s.planet('jupiter', 1.18);
  const moons = meta.map((m, i) => {
    const color = parseInt(m.color.slice(1), 16);
    return {
      id: m.id,
      orbit: s.trail(circle(m.aRj * 0.29), color, 0.78 / m.periodDays),
      mesh: s.planet(m.id, [0.175, 0.152, 0.25][i]),
      tag: s.label(m.name, color),
      ray: s.line([V(), V()], color, 0.45),
    };
  });
  const meet = sampleLaplaceCycle(568).ioEuropaHits.reduce((best, c) =>
    Math.abs(c.elapsedDays - 7) < Math.abs(best.elapsedDays - 7) ? c : best,
  );
  return {
    ...s.controls,
    kicker: 'JUPITER  /  拉普拉斯共振',
    tools: '共振实验台',
    steps: ['起始相位', '一、二交会', '完整节拍'],
    switches: ['立体轨道', '俯视相位'],
    initial: 0.31,
    duration: 24000,
    note: 'IMCCE L1.2 · 平均轨道上高亮约 0.78 天的路程，星体放大，照明示意 · 拖动旋转',
    draw(p, mode, w, h, dpr) {
      const days = arc(p, 0, meet.elapsedDays, LAPLACE_SPAN_DAYS);
      const a = laplaceStateAt(LAPLACE_START_MS + days * 86400000);
      jupiter.rotation.y = (days * 2 * Math.PI) / 0.41354;
      for (const { mesh, id, tag, ray, orbit } of moons) {
        const m = a.moons[id];
        mesh.position.set(m.xRj, m.zRj, -m.yRj).multiplyScalar(0.29);
        mesh.rotation.y = m.lonRad + Math.PI;
        tag.point.copy(mesh.position).y += mode ? 0.85 : 0.54;
        if (mode) tag.point.z += 0.53;
        s.ray(ray, V(), mesh.position);
        ray.visible = !!mode;
        orbit.material.uniforms.head.value = m.lonRad / (2 * Math.PI);
      }
      s.render(w, h, dpr, { width: 11, height: mode ? 14 : 9.8, el: mode ? 1.5 : 0.51, az: -0.36 });
      return {
        head: a.ioEuropaConjunction ? '木卫一和二同向，木卫三在另一边' : '从内到外，公转圈数约为 4 ∶ 2 ∶ 1',
        detail:
          '木卫一、二、三分别绕行 ' +
          Object.values(a.orbits)
            .map((n) => n.toFixed(2))
            .join(' / ') +
          ' 圈',
        reading: 'Φ ' + a.phiLaplaceDeg.toFixed(1) + '°',
      };
    },
  };
}
