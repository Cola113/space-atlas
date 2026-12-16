import { physicalDefinitions } from './physics/definitions.js';
import frontierShapes from './physics/frontier-shapes.json';
import expeditionShapes from './physics/expedition-shapes.json';
import irregularShapes from './physics/irregular-shapes.json';
import { ResourceQueue } from './resource-queue.js';

// Display shapes and prose only. Motion definitions live in physics/body-definitions.json
// and the astronomical providers; shape ratios never change physical radii.
function measuredAxes(id) {
  const [a,b,c] = physicalDefinitions.bodies[id].radius.semiAxesKm;
  return [1,c/a,b/a]; // Three's +Y axis is the spin axis.
}

// Every body whose radius record carries semi-axes takes its silhouette from those
// numbers, so the globe mesh, the landmark anchors, the landing pins and the ring
// shadow all share one sourced shape. Bodies with official NASA PDS / NAIF 3D shape
// models additionally carry a radialShape elevation grid (single-valued r(lat, lon))
// preserving seamless equirectangular UVs and exact surface anchoring.
// Sources, retrieval dates and the residual approximations are in BODY_MODELS.md.
const measuredShapes = Object.fromEntries(
  Object.entries(physicalDefinitions.bodies)
    .filter(([, body]) => body.radius.semiAxesKm)
    .map(([id]) => [id, {
      shape: measuredAxes(id),
      ...(irregularShapes.bodies[id] ? { radialShape: irregularShapes.bodies[id] } : {}),
    }]),
);

// Bodies with no published triaxial shape. Their outline is still an assumption and
// is labelled as one in BODY_MODELS.md; nothing here may be read as a measurement.
const estimatedShapes = {
  namaka: { shape: [1, .82, .9], shapeEstimated: true },
};

export const bodyModels = {
  ...measuredShapes,
  ...estimatedShapes,
  ...Object.fromEntries(Object.entries(frontierShapes).map(([id, data]) => [id, {
    ...measuredShapes[id], ...(data.vertices ? { plateMesh: data } : { radialShape: data }),
  }])),
  bennu: { plateMesh: expeditionShapes.bennu, spinNote: '任务 PCK；采样时期附近适用' },
  'comet-67p': { plateMesh: expeditionShapes['comet-67p'], spinNote: 'Cheops 任务姿态；超出 2014 年 8—9 月以当时转速外推' },
  makemake: { spinNote: '自转约 22.8 小时（采用双峰解）' },
  haumea: { ...measuredShapes.haumea, rings: {inner: 1.94, outer: 2.08}, spinNote: '自转约 3.92 小时；极轴采用掩星环平面的优选解，经线零点未校准' },
  eris: { spinNote: '自转约 15.8 天，与阋卫一同步' },
  phoebe: { ...measuredShapes.phoebe, spinNote: '独立自转约 9.3 小时' },
  himalia: { ...measuredShapes.himalia, spinNote: '独立自转约 7.78 小时' },
  nereid: { ...measuredShapes.nereid, spinNote: '独立自转约 11.6 小时' },
  hyperion: { ...measuredShapes.hyperion, spinNote: '非规则翻滚示意，不能预测实际朝向' },
  ariel: { ...measuredShapes.ariel, description: '天王星的主要冰质卫星之一，近球形的表面交织着峡谷、断裂和撞击坑。' },
  umbriel: { ...measuredShapes.umbriel, description: '天王星的主要冰质卫星之一，近球形的深暗表面保存了密集的古老撞击坑。' },
  titania: { ...measuredShapes.titania, description: '天王星最大的卫星，近球形的冰岩世界，表面留有巨大断裂和撞击痕迹。' },
  oberon: { ...measuredShapes.oberon, description: '天王星外侧的主要卫星，近球形的古老地表布满撞击坑和明亮喷出物。' },
  atlas: { ...measuredShapes.atlas },
  pan: { ...measuredShapes.pan },
  janus: { ...measuredShapes.janus, orbit: 3.15, spinNote: '当前为平均椭圆，未模拟真实的约四年共轨道交换；放大的模型可能在示意图中重叠' },
  epimetheus: { ...measuredShapes.epimetheus, orbit: 3.15, spinNote: '当前为平均椭圆，未模拟真实的约四年共轨道交换；放大的模型可能在示意图中重叠' },
  hiiaka: { ...measuredShapes.hiiaka, spinNote: '独立自转约 9.68 小时；尺寸与轮廓采用 2025 年发表的掩星模型，地貌仍为艺术示意' },
  dysnomia: { spinNote: '采用与公转同步的自转示意' },
};

// Source imports have the full buffers. Published builds split them by body,
// sharing one model object between the orbit mesh, markers and surface sky.
export const shapeQueue = new ResourceQueue(2, { foregroundPriority: 85 });

export function shapeDataUrl(body) {
  return body?.radialShape?.dataUrl || body?.plateMesh?.dataUrl;
}

function decodeBinaryShape(buffer) {
  if (buffer.byteLength < 20) throw new Error('Truncated binary shape header');
  const view = new DataView(buffer);
  // Magic "SHP1" = 0x31504853 little-endian
  if (view.getUint32(0, true) !== 0x31504853) throw new Error('Invalid binary shape magic');
  const kind = view.getUint32(4, true);
  const lenA = view.getUint32(8, true);
  const lenB = view.getUint32(12, true);
  const lenC = view.getUint32(16, true);
  if (20 + lenA + lenB + lenC > buffer.byteLength) throw new Error('Truncated binary shape payload');
  let offset = 20;
  if (kind === 1) {
    return { radiiU16: new Uint8Array(buffer, offset, lenA) };
  }
  const positionsI16 = new Uint8Array(buffer, offset, lenA);
  offset += lenA;
  const indicesU16 = new Uint8Array(buffer, offset, lenB);
  offset += lenB;
  const out = { positionsI16, indicesU16 };
  if (lenC > 0) out.uvU16 = new Uint8Array(buffer, offset, lenC);
  return out;
}

export async function loadBodyShape(body, priority) {
  const url = shapeDataUrl(body);
  if (!url) return;
  const shape = body.radialShape || body.plateMesh;
  const data = await shapeQueue.run(url, async (signal, admittedPriority) => {
    const response = await fetch(url, { signal, priority: admittedPriority >= 85 ? 'high' : 'low' });
    if (!response.ok) throw new Error(`Shape HTTP ${response.status}`);
    const payload = url.endsWith('.bin')
      ? decodeBinaryShape(await response.arrayBuffer())
      : await response.json();
    if (body.radialShape ? !payload.radiiU16 : !payload.positionsI16 || !payload.indicesU16 || (body.id === 'arrokoth' && !payload.uvU16))
      throw new Error('Incomplete body shape');
    return payload;
  }, { priority });
  Object.assign(shape, data);
  delete shape.dataUrl;
  shapeQueue.forget(url);
}
