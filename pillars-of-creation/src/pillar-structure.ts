// Segments are separated by empty slices in the published model volume.
// Names describe the reference viewpoint. The model depth is interpretive.
export const PILLAR_PARTS = [
  { id: 'far', name: '左柱 · 远侧云团', range: [-80,-43], center: [-12.5,-2.5,-60.75], span: [40,91,35], eye: [-13,6,-4], note: '参考正面中最高的云团。它与前方较低的云团沿视线重叠，侧望时才显出间隔。' },
  { id: 'front', name: '左柱 · 近侧云团', range: [-43,-13], center: [-8.5,-27.5,-28.5], span: [42,41,29], eye: [-9,-12,16], note: '正面投影叠在远侧云团前方。单独查看可区分投影重合与模型中的深度关系。' },
  { id: 'middle', name: '中柱', range: [-13,35], center: [12,-12.5,4], span: [34,71,36], eye: [16,1,67], note: '模型中与左柱分开的中间云团。边缘细节、气体密度与色彩在渲染时由程序创作。' },
  { id: 'near', name: '右柱', range: [35,80], center: [26,-22.5,61.5], span: [34,51,33], eye: [38,-7,112], note: '参考正面中较低的右侧云团。原打印模型下方支撑已作近似补齐，不能将补齐部分当成观测地形。' },
] as const;

export type PillarStructure = {
  selected: number;
  isolated: boolean;
  opacity: number;
  clipping: boolean;
  cut: number;
  axis: 'depth' | 'height';
};
export const defaultStructure = (): PillarStructure => ({ selected: -1, isolated: false, opacity: 1, clipping: false, cut: 80, axis: 'depth' });
export function validateStructure(value: Partial<PillarStructure> | undefined): PillarStructure {
  const base = defaultStructure();
  if (!value) return base;
  const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  if (finite(value.selected) && Number.isInteger(value.selected) && value.selected >= -1 && value.selected < PILLAR_PARTS.length) base.selected = value.selected;
  base.isolated = value.isolated === true && base.selected >= 0;
  if (finite(value.opacity)) base.opacity = Math.max(.08,Math.min(1,value.opacity));
  base.clipping = value.clipping === true;
  if (value.axis === 'height') base.axis = 'height';
  const span = base.axis === 'height' ? 48 : 80;
  if (finite(value.cut)) base.cut = Math.max(-span,Math.min(span,value.cut));
  return base;
}
export function pillarPartAtDepth(z: number) { return z < -43 ? 0 : z < -13 ? 1 : z < 35 ? 2 : 3; }
