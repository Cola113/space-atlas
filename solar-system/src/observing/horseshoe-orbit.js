import { stage, V, polar, gold, ice } from './stage.js';
import {
  horseshoeStateAt,
  sampleHorseshoeCycle,
  HORSESHOE_SWAP1_DAY as swap,
  HORSESHOE_CYCLE_DAYS as cycle,
} from '../sky-lab/horseshoe-orbit-model.js';

export async function observation(options) {
  const s = await stage(options, ['saturn', 'janus', 'epimetheus']);
  const saturn = s.planet('saturn', 1.36);
  const { samples } = sampleHorseshoeCycle(1200);
  const position = (m) => polar(4.12 + m.daKm * 0.012, m.thetaRad);
  const close = (m) => V((m.thetaRad + (m.id === 'janus' ? 0 : -Math.PI * 2) + 0.71) * 22, 0, m.daKm * 0.042);
  const approach = samples.filter((a) => Math.abs(a.day - swap) < 78);
  const moons = ['janus', 'epimetheus'].map((id, i) => {
    const color = i ? ice : gold;
    return {
      id,
      mesh: s.planet(id, 1),
      tag: s.label('', color),
      orbit: s.trail(
        samples.map((a) => position(a[id])),
        color,
        0.13,
      ),
      path: s.trail(
        approach.map((a) => close(a[id])),
        color,
        0.34,
        false,
      ),
    };
  });
  const gap = s.line([V(), V()], 0xfff2d6, 0.36);
  return {
    ...s.controls,
    kicker: 'SATURN  /  马蹄形共轨',
    tools: '换轨实验台',
    initial: 0.29,
    duration: 22000,
    steps: ['靠近', '最近距离', '分离'],
    switches: ['共转全景', '近距换轨'],
    draw(p, mode, w, h, dpr) {
      const a = horseshoeStateAt(swap + (p - 1) * (mode ? 58 : cycle / 4));
      saturn.visible = !mode;
      for (const { id, mesh, tag, orbit, path } of moons) {
        const m = a[id];
        orbit.visible = !mode;
        path.visible = !!mode;
        orbit.material.uniforms.head.value = a.day / cycle;
        path.material.uniforms.head.value = (a.day - approach[0].day) / (approach.at(-1).day - approach[0].day);
        mesh.scale.setScalar(m.meanRadiusKm * (mode ? 0.007 : 0.0022));
        mesh.position.copy(mode ? close(m) : position(m));
        mesh.rotation.y = m.thetaRad + Math.PI;
        tag.el.textContent = m.shortName + (Math.abs(m.daKm) < 0.1 ? '' : m.daKm > 0 ? ' · 外轨' : ' · 内轨');
        tag.point.copy(mesh.position).y += (id === 'janus' ? 1 : -1) * (mesh.scale.x + 0.36);
      }
      gap.visible = !!mode;
      if (mode) s.ray(gap, ...moons.map((b) => b.mesh.position));
      s.render(
        w,
        h,
        dpr,
        mode
          ? { az: 0.25, el: 0.68, width: 10, height: 7.4, focus: V(-1, 0, 0) }
          : { az: -0.25, el: 0.54, height: 10.6, width: 11.5 },
      );
      return {
        head:
          Math.abs(a.deltaAKm) < 2
            ? '相距最近，开始交换内外轨道'
            : a.janusIsOuter
              ? '土卫十一在内圈，逐渐追上'
              : '土卫十换到内圈，逐渐领先',
        detail:
          '两星相距 ' +
          Math.round(a.separationKm).toLocaleString('zh-CN') +
          ' 公里　轨道半长轴相差 ' +
          Math.abs(a.deltaAKm).toFixed(1) +
          ' 公里',
        note: '共面引导中心模型 · 卫星与径向差放大，近景展开共转轨道 · 拖动旋转',
        reading: '第 ' + Math.round(a.day) + ' 天',
      };
    },
  };
}
