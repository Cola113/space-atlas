import { DARK_BAY, M43, ORION_BAR, TRAPEZIUM } from './Field';
import { wideView, type FreeView } from './Camera';
import { ORION_LANDMARK_IDS } from '../../platform/share-state';

export type LandmarkId = typeof ORION_LANDMARK_IDS[number];
type Landmark = { id: LandmarkId; name: string; position: readonly [number, number, number]; view: FreeView;
  detail: string; band: string; source: string; reference: string };
const structure = 'https://iopscience.iop.org/article/10.1088/0004-6256/140/4/985';
const nearInfrared = 'https://www.eso.org/public/images/eso1006a/';
const view = (p: readonly number[], zoom: number, yaw = .05, pitch = .04): FreeView =>
  ({ yaw, pitch, zoom, u: p[0], v: p[1] });
const PROPLYDS = [.472, .537, -5.2] as const;
export const LANDMARKS: Landmark[] = [
  { id:'trapezium',name:'梯形星团',position:TRAPEZIUM,view:view(TRAPEZIUM,3.2),
    detail:'年轻的大质量 O/B 型星群。θ¹ Ori C 的紫外辐射提供 M42 核心空腔的大部分电离能量。',
    band:'可见光中可定位梯形星团。',source:structure,reference:'O’Dell 等 · M42 三维结构' },
  { id:'bar',name:'猎户座棒',position:ORION_BAR,view:view(ORION_BAR,2.8,-.11,.065),
    detail:'位于梯形星团东南约 2′。侧视的致密电离边缘紧邻光致离解区，描出明亮斜脊。',
    band:'以可见光观察亮脊，近红外可对照后方分子云。',source:'https://doi.org/10.1051/0004-6361/202346747',reference:'Habart 等 · Orion Bar' },
  { id:'dark-bay',name:'暗湾 / 鱼嘴',position:DARK_BAY,view:view(DARK_BAY,2.7,.15,-.05),
    detail:'M42 核心东北侧的前景分子尘埃。尘埃吸收和散射可见光，使凹入核心的暗带变得醒目。',
    band:'切换近红外，观察部分被遮挡而在 VISTA 影像中出现的星点。',source:nearInfrared,reference:'ESO · VISTA 近红外影像' },
  { id:'m43',name:'M43 德梅朗星云',position:M43,view:view(M43,2.65,-.06,-.06),
    detail:'NGC 1982 位于 M42 北侧，与主空腔之间隔着暗尘埃。NU Orionis 为小空腔提供电离辐射。',
    band:'可见光突出分隔尘埃带。',source:structure,reference:'O’Dell 等 · M42 与 M43' },
  { id:'proplyds',name:'原行星盘与激波区',position:PROPLYDS,view:view(PROPLYDS,3.5,-.10,-.07),
    detail:'梯形星团附近有受紫外辐射蒸发的原行星盘，以及年轻恒星喷流形成的赫比格–哈罗激波。',
    band:'图钉标示区域。辨认单个盘或激波需更高分辨率观测。',source:'https://esahubble.org/images/heic0601a/',reference:'ESA/Hubble · M42 影像和原行星盘说明' },
  { id:'overview',name:'M42 / M43 全貌',position:[.62,.29,-6],view:wideView,
    detail:'Menten 等使用 VLBA 测得 414 ± 7 pc，约 1,350 ± 23 光年。哈勃 30.03′ × 30.03′ 画幅在这一距离横跨约 11.8 光年。',
    band:'图上角尺度为观测平面的投影参考。',source:'https://www3.mpifr-bonn.mpg.de/staff/abrunthaler/pub/orion-parallax.pdf',reference:'Menten 等 (2007) · VLBA 视差' },
];
