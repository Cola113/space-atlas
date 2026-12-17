import { sweptLight } from './exposure.js';
import { stage, V, gold, ice } from './stage.js';
import { KEPLER_PRESETS, sampleSweptSector, keplerStateAt } from '../sky-lab/kepler-area-model.js';

export async function observation(options) {
  const s = await stage(options, ['sun', 'mars', 'halley']);
  const star = s.planet('sun', 0.46);
  // Keep the ellipse undistorted. Translate the focus, never scale the two axes independently.
  const orbits = KEPLER_PRESETS.slice(1).map(({ aAu, e, id, name }) => {
    const point = (a) => V(4 * (a.xAu / aAu + e), 0, (-4 * a.yAu) / aAu);
    const focus = V(4 * e, 0, 0);
    const dt = 0.14;
    const orbit = sweptLight(s.scene, 4, e, dt);
    const sections = [0, 0.5].map((phase, i) => {
      const start = phase - dt / 2;
      const area = sampleSweptSector(aAu, e, start, dt);
      const color = i ? ice : gold;
      const body = s.planet(id, id === 'mars' ? 0.28 : 0.13);
      const tag = s.label('', color);
      return {
        area,
        update(visible, p) {
          tag.visible = body.visible = visible;
          if (!visible) return;
          const a = keplerStateAt(aAu, e, start + (dt * p) / 2);
          body.position.copy(point(a));
          body.rotation.y = p * 3;
          tag.el.textContent = (i ? '远日段 ' : '近日段 ') + a.speedKmS.toFixed(1) + ' km/s';
          tag.point.copy(body.position).y += i ? -0.56 : 0.56;
        },
      };
    });
    return { name, sections, focus, orbit };
  });
  return {
    ...s.controls,
    kicker: 'KEPLER  /  等时间扫过等面积',
    tools: '面积定律实验台',
    steps: ['同时出发', '近点与远点', '比较面积'],
    switches: ['火星', '哈雷彗星'],
    initial: 1.34,
    duration: 17000,
    note: '理想二体轨道 · 同一天体的两段时间并排播放，星体放大，光迹标出已扫面积 · 拖动旋转',
    draw(p, mode, w, h, dpr) {
      const current = orbits[mode];
      for (const item of orbits) {
        const visible = item === current;
        item.orbit.visible = visible;
        for (const section of item.sections) section.update(visible, p);
      }
      current.orbit.material.uniforms.head.value = p / 2;
      star.position.copy(current.focus);
      star.scale.setScalar(mode ? 0.086 : 0.48);
      const [near, far] = current.sections.map((k) => k.area);
      s.render(w, h, dpr, { width: 11, height: mode ? 5.3 : 11, az: mode ? -0.24 : 0.16, el: mode ? 0.95 : 0.64 });
      return {
        head: current.name + '走过的弧长不同，扫过的面积相同',
        detail:
          '完整扇区各为 ' +
          near.exactAreaAu2.toFixed(2) +
          ' AU²　近日段弧长是远日段的 ' +
          (near.arcLengthAu / far.arcLengthAu).toFixed(1) +
          ' 倍',
        reading: mode ? ((near.dtYears * p) / 2).toFixed(2) + ' 年' : ((near.dtDays * p) / 2).toFixed(1) + ' 天',
      };
    },
  };
}
