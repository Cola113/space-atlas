import * as THREE from 'three';
import { skyRotation } from './sky-coordinates.js';
import { physicalData } from './physical-scale.js';
import { physicalState } from './physics/state.js';
import { computeMoonTransit, MOON_TRANSIT_SYSTEMS, physicalAxes, physicalGeometryRotation } from './moon-transits.js';
import { geographicNormal } from './titan-glint.js';
import { ringShadowAnchor } from './feature-anchors.js';
import { primarySunspotAnchor } from './solar-sunspots.js';

export const MOMENT_GROUPS = Object.freeze([
  { id: 'transit', label: '凌星与日食' },
  { id: 'phenomenon', label: '行星奇观' },
  { id: 'inner-surface', label: '近地着陆' },
  { id: 'outer-surface', label: '深空着陆' },
]);

// Curated observation moments and live ephemeris event finder.
// Every date here is evaluated by the app's own physical state (JPL year bundles or
// Astronomy Engine); no physical position, attitude or shadow is fabricated to fit a view.
export const CELESTIAL_MOMENTS = Object.freeze([
  // ── 凌星与日食 (6) ──────────────────────────────────────────────
  {
    id: 'io-shadow-transit',
    group: 'transit',
    category: 'orbit',
    title: '木卫一影凌木星',
    meta: '木星 · 2026-01-02',
    subtitle: '木星 · 2026-01-02 13:00 UTC',
    bodyId: 'jupiter',
    date: '2026-01-02T13:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'shadow-transit',
    transitMoon: 'io',
    brief: '本影与本体同框滑过木星云带',
    summary: '木卫一走到太阳与木星之间，本影与半影同时滑过南热带云带，卫星本体也在近侧凌星。',
    provenance: 'Astronomy Engine IMCCE L1.2 · 影心与本影直径已与 JPL DE440 独立复核（差 0.07%）',
  },
  {
    id: 'jupiter-double-transit',
    group: 'transit',
    category: 'orbit',
    title: '木卫一、二双星同凌',
    meta: '木星 · 2026-12-29',
    subtitle: '木星 · 2026-12-29 15:00 UTC',
    bodyId: 'jupiter',
    date: '2026-12-29T15:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'shadow-transit',
    transitMoon: 'io',
    transitMoons: Object.freeze(['io', 'europa']),
    brief: '两颗伽利略卫星本影同落云顶',
    summary: '木卫一（约 3,031 km）与木卫二（约 2,066 km）本影同时落在木星日面中央，相距约 1.74 万公里。',
    provenance: 'Astronomy Engine IMCCE L1.2 · 实测扁球体求交 + 有限太阳盘本影/半影',
  },
  {
    id: 'ganymede-shadow-transit',
    group: 'transit',
    category: 'orbit',
    title: '木卫三影凌木星',
    meta: '木星 · 2026-12-24',
    subtitle: '木星 · 2026-12-24 06:15 UTC',
    bodyId: 'jupiter',
    date: '2026-12-24T06:15:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'shadow-transit',
    transitMoon: 'ganymede',
    brief: '太阳系最大卫星投下 3,529 km 本影',
    summary: '木卫三正对木星日面中心经过，在赤道云带投下约 3,529 km 宽的巨型圆形本影。',
    provenance: 'Astronomy Engine IMCCE L1.2 · 实测扁球体求交 + 有限太阳盘本影/半影',
  },
  {
    id: 'titan-shadow-transit',
    group: 'transit',
    category: 'orbit',
    title: '土卫六影凌土星',
    meta: '土星 · 2025-02-24',
    subtitle: '土星 · 2025-02-24 15:00 UTC',
    bodyId: 'saturn',
    date: '2025-02-24T15:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'shadow-transit',
    transitMoon: 'titan',
    brief: '侧视环面下，近四千公里本影掠云顶',
    summary: '土星春分前夕光环接近侧视，土卫六巨大的本影（约 3,992 km）正好投射在土星云顶上。',
    provenance: '本地 JPL SAT441 星历 · 实测扁球体求交 + 有限太阳盘本影/半影',
  },
  {
    id: 'triton-shadow-transit',
    group: 'transit',
    category: 'orbit',
    title: '海卫一影凌海王星',
    meta: '海王星 · 2046-07-07',
    subtitle: '海王星 · 2046-07-07 03:30 UTC',
    bodyId: 'neptune',
    date: '2046-07-07T03:30:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'shadow-transit',
    transitMoon: 'triton',
    brief: '九十年一遇逆行影凌，本体同框',
    summary: '海卫一逆行倾角约 157°，每约九十年才迎来一次影凌季；2046 年峰期其约 2,602 km 本影近直射海王星赤道云顶，同时可见近侧凌星本体。',
    provenance: '本地 JPL NEP098 星历（16 历元与 Horizons 最大差 16 m）· 实测扁球体求交 + 有限太阳盘本影/半影',
  },
  {
    id: 'phobos-mars-sky',
    group: 'transit',
    category: 'surface',
    title: '火卫一 · 火星日食出影',
    meta: '火卫一 · 2026-09-27',
    subtitle: '火卫一地表 · 2026-09-27 00:52 UTC',
    bodyId: 'phobos',
    siteId: 'phobos-311e',
    aimBetween: ['Mars', 'Sun'],
    date: '2026-09-27T00:52:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '42° 巨型火星悬空，倒放可看日食',
    summary: '火卫一刚走出火星影锥 12 分钟，视直径超过 42° 的火星悬在斯蒂克尼坑缘上方；切换倒放可回看火星日食。',
    provenance: '本地 JPL MAR099 星历（与 CSPICE 差 <0.65 m）· 轨道影像参考重绘全景',
  },

  {
    id: 'total-eclipse-2027', group: 'transit', category: 'orbit',
    title: '地球 · 2027 日全食', bodyId: 'earth', date: '2027-08-02T09:10:00Z',
    meta: '地球 · 2027-08-02', subtitle: '地球 · 2027-08-02 09:10 UTC',
    playing: false, speed: 500, cameraMode: 'lunar-shadow',
    brief: '从太空追踪月影横越非洲',
    summary: '从向阳侧俯视北非，播放观察月影移动。全食带特写可切换地面观测站。',
    provenance: 'NASA GSFC 全食带两分钟样点 · 轨道阴影按地月几何计算，曝光增强',
  },
  {
    id: 'saturn-starlight', group: 'transit', category: 'orbit',
    title: '土星环掩星', bodyId: 'saturn', date: '2032-08-15T12:00:00Z',
    meta: '土星 · 2032-08-15', subtitle: '土星 · 2032-08-15 12:00 UTC',
    playing: false, speed: 1000, cameraMode: 'pole-rings',
    brief: '拖动视角，看背景星穿过环缝',
    summary: '沿视线穿过环面时，星光随局部光深改变。视点由相机决定，并非地面预报。',
    provenance: 'HYG 星表与土星环径向光深 · 星等对比增强，非指定恒星的掩星预报',
  },
  {
    id: 'venus-crescent', group: 'phenomenon', category: 'orbit',
    title: '金星 · 一弯月牙', bodyId: 'venus', date: '2025-03-12T00:00:00Z',
    meta: '金星 · 2025-03-12', subtitle: '金星 · 2025-03-12 00:00 UTC',
    playing: false, speed: 1000, cameraMode: 'from-earth',
    brief: '沿地球方向近看金星的细弧',
    summary: '初始镜头取地球方向，放大金星云顶。转动镜头自由观察明暗分界线。',
    provenance: 'Astronomy Engine 同时刻日心位置 · 初始视向取自地球，不含光行时，近景展示',
  },
  {
    id: 'mars-three-forks', group: 'inner-surface', category: 'surface',
    title: '火星三岔口 · 毅力号样本管', bodyId: 'mars', siteId: 'mars-three-forks',
    date: '2023-01-31T22:48:54Z', meta: '火星 · Sol 693', subtitle: '三岔口 · 2023-01-31',
    playing: false, cameraMode: 'surface',
    brief: '环顾投管现场，右侧可查样本实拍',
    summary: '在三岔口着陆区环顾四周，样本管特写可逐一查看十支备份样本。',
    provenance: 'NASA/JPL-Caltech/ASU/MSSS · Mastcam-Z PIA25736，Sol 693',
  },

  // ── 行星奇观 (9) ────────────────────────────────────────────────
  {
    id: 'saturn-ring-opening',
    group: 'phenomenon',
    category: 'orbit',
    title: '土星大张角光环与环影',
    meta: '土星 · 2032-08-15',
    subtitle: '土星 · 2032-08-15 12:00 UTC',
    bodyId: 'saturn',
    date: '2032-08-15T12:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'ring-shadow',
    brief: '南至点环面大张，401 区环影清晰',
    summary: '土星南至点前后光环大角度张开，401 区公里级实测环带在云顶投下清晰环影与卡西尼环缝亮带。',
    provenance: 'PDS COUVIS_8001 光学厚度剖面 + Chandrasekhar 多次散射求解',
  },
  {
    id: 'daphnis-shadows',
    group: 'phenomenon', category: 'orbit',
    title: '土卫三十五掀起的长影',
    meta: '土星春分前 · 2009-08-01',
    subtitle: '基勒缝 · 2009-08-01 06:00 UTC',
    bodyId: 'daphnis', date: '2009-08-01T06:00:00Z',
    playing: false, speed: 1000, cameraMode: 'keeler',
    brief: '阳光贴着环面，冰浪投下锯齿状长影',
    summary: '土星春分前，太阳与环面的夹角只有约 0.15°。开启活动模拟，观察缝边隆起投下的长影。卫星和环缝已放大，波形与阴影为示意。',
    provenance: 'NASA / JPL · Cassini PIA11655，SAT393 旧轨道解，非原片时刻复现',
  },
  {
    id: 'saturn-ring-crossing',
    group: 'phenomenon',
    category: 'orbit',
    title: '土星 2025 环面穿越',
    meta: '土星 · 2025-03-23',
    subtitle: '土星 · 2025-03-23 16:00 UTC',
    bodyId: 'saturn',
    date: '2025-03-23T16:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'ring-edge',
    brief: '阳光掠射赤道，光环收成细线',
    summary: '太阳几乎位于土星赤道环面内，宽阔光环收窄成近乎侧视的细线，环面掠射透射与暗面对比尤为明显。',
    provenance: 'Astronomy Engine + NAIF PCK00011 极轴姿态',
  },
  {
    id: 'saturn-north-hexagon',
    group: 'phenomenon',
    category: 'orbit',
    title: '土星北极六边形风暴',
    meta: '土星 · 2017-05-24 · 示意',
    subtitle: '土星 · 2017-05-24 12:00 UTC',
    bodyId: 'saturn',
    date: '2017-05-24T12:00:00Z',
    playing: true,
    speed: 1000,
    cameraMode: 'north-pole',
    schematic: true,
    brief: '北夏至阳光直射，俯瞰 78°N 急流',
    summary: '2017 年土星北夏至太阳直射北纬 26.7°，整个北极 78°N 六边形急流与淡蓝色极地风眼沐浴在明朗日照与金黄光化学霾之中。',
    provenance: 'Astronomy Engine + NAIF PCK00011 · 卡西尼号自然色实拍极投影（PIA21611）叠加沿六边形流线加速云流示意',
  },
  {
    id: 'titan-sea-glint',
    group: 'phenomenon',
    category: 'orbit',
    title: '土卫六北极海面日镜',
    meta: '土卫六 · 2014-08-19',
    subtitle: '土卫六 · 2014-08-19 14:00 UTC',
    bodyId: 'titan',
    date: '2014-08-19T14:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'titan-glint',
    glintTarget: Object.freeze({ latitude: 63.1055, longitude: 42.0117 }),
    brief: '阳光在克拉肯液态烃海面映出亮斑',
    summary: '太阳光在克拉肯海与丽姬亚海的液态烃海面上形成镜面反射，镜头直接对准反光角平分方向。',
    provenance: 'JPL SAT441 + 卡西尼雷达湖岸线（PIA17655）· 依据 5 μm 观测的可见光视觉增强',
  },
  {
    id: 'sun-differential-spots',
    group: 'phenomenon',
    category: 'orbit',
    title: '太阳黑子与差动自转',
    meta: '太阳 · 2025-07-01 · 示意',
    subtitle: '太阳 · 2025-07-01（第 25 周峰年附近 · 100k×）',
    bodyId: 'sun',
    date: '2025-07-01T12:00:00Z',
    playing: true,
    speed: 100000,
    cameraMode: 'sunspot',
    schematic: true,
    brief: '100k× 直观看到赤道黑子超前高纬',
    summary: '赤道自转周期约 24.5 天、30° 纬约 25.7 天；在 100k× 流速下可直观看到低纬黑子逐渐超前高纬活动区。',
    provenance: 'Snodgrass & Ulrich (1990) 差动自转经验公式 · 黑子位置与活动周为程序示意',
  },
  {
    id: 'uranus-tilted-rings',
    group: 'phenomenon',
    category: 'orbit',
    title: '天王星 98° 躺倒环系',
    meta: '天王星 · 2030-06-15',
    subtitle: '天王星 · 2030-06-15 12:00 UTC',
    bodyId: 'uranus',
    date: '2030-06-15T12:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'pole-rings',
    brief: '北极近正对太阳，13 道细环全张开',
    summary: '2030 年天王星北夏至前后太阳直射北纬 82.2°，13 道实测环带几乎正对阳光展开。',
    provenance: 'Astronomy Engine + PDS 天王星环系边界表 + NAIF PCK00011 极轴',
  },
  {
    id: 'enceladus-south-plume',
    activityLandmark: 'ice-plume',
    group: 'phenomenon',
    category: 'orbit',
    title: '土卫二南极冰粒喷流',
    meta: '土卫二 · 2032-08-15 · 示意',
    subtitle: '土卫二 · 2032-08-15 12:00 UTC',
    bodyId: 'enceladus',
    date: '2032-08-15T12:00:00Z',
    playing: true,
    speed: 1000,
    cameraMode: 'south-pole',
    schematic: true,
    brief: '南极虎纹裂缝向太空喷出冰晶羽流',
    summary: '土星南至点前后南极受光，侧逆光视角下可见土卫二南极冰壳喷出的羽流粒子。',
    provenance: '本地 JPL SAT441 星历 · 南极喷流粒子位置与亮度为卡西尼观测示意',
  },
  {
    id: 'earth-night-lights',
    group: 'phenomenon',
    category: 'orbit',
    title: '地球夜侧城市灯火',
    meta: '地球 · 2026-09-22',
    subtitle: '地球 · 2026-09-22 15:30 UTC',
    bodyId: 'earth',
    date: '2026-09-22T15:30:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'night-side',
    nightView: true,
    brief: '俯瞰东亚与欧亚夜光及晨昏线',
    summary: '秋分前后转向地球背阳面，NASA Black Marble 城市夜光与晨昏微光同框显现。',
    provenance: 'Astronomy Engine 轨道与姿态 · NASA Black Marble 2016 全球合成夜光（非实时）',
  },

  // ── 近地着陆 (6) ────────────────────────────────────────────────
  {
    id: 'earth-moonrise',
    group: 'inner-surface',
    category: 'surface',
    title: '冒纳凯阿 · 中秋满月',
    meta: '地球 · 2026-09-27',
    subtitle: '地球地表 · 2026-09-27 05:30 UTC',
    bodyId: 'earth',
    siteId: 'earth',
    date: '2026-09-27T05:30:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '4207 米火山顶云海，99.5% 满月升起',
    summary: '海拔 4207 米死火山顶，夏威夷黄昏后 99.5% 满月刚升起至云海上方 15.1°；可用「望向」中的「月亮」取景，再用滚轮或双指放大细看。',
    provenance: 'Astronomy Engine 顶心视角 · 火山地貌与独立云海为艺术重建',
  },
  {
    id: 'moon-apollo15',
    group: 'inner-surface',
    category: 'surface',
    title: '阿波罗 15 号 · 月面望地球',
    meta: '月球 · 1971-08-01',
    subtitle: '月球地表 · 1971-08-01 17:00 UTC',
    bodyId: 'moon',
    siteId: 'moon',
    date: '1971-08-01T17:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'surface',
    brief: '1971 实拍月面全景，地球高悬 68°',
    summary: '1971 年哈德利-亚平宁着陆区实拍全景，地球高悬 68.3°；滚轮放大可见地球夜侧城市灯光。',
    provenance: 'NASA 阿波罗 15 号实拍全景拼接 · IAU 月球姿态与共享地球夜光',
  },
  {
    id: 'moon-chang-e-4',
    group: 'inner-surface',
    category: 'surface',
    title: '嫦娥四号 · 月背冯·卡门坑',
    meta: '月球背面 · 2019-01-03',
    subtitle: '月球背面 · 2019-01-03 02:26 UTC',
    bodyId: 'moon',
    siteId: 'moon-farside',
    date: '2019-01-03T02:26:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'surface',
    brief: '人类首次着陆月背，地球永不升起',
    summary: '定格 2019 年嫦娥四号着陆时刻，冯·卡门坑底朝阳高 31.5°，地球永远藏在地平线下方 −39.2°。',
    provenance: 'Astronomy Engine + 嫦娥四号着陆点坐标论文 · 地貌依据公开资料艺术重建',
  },
  {
    id: 'mars-curiosity',
    group: 'inner-surface',
    category: 'surface',
    title: '好奇号 · 火星盖迪兹谷',
    meta: '火星 · 2026-09-12',
    subtitle: '火星地表 · 2026-09-12 02:00 UTC',
    bodyId: 'mars',
    siteId: 'mars',
    date: '2026-09-12T02:00:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '341 张实拍拼接，层状岩壁与古河道',
    summary: '好奇号在夏普山麓盖迪兹谷拍下的实拍全景拼接，午后约 29.2° 斜阳照亮河道碎石与岩层。',
    provenance: 'NASA / JPL PIA26410 实拍拼接（缺测脚下 AI 补绘）· 火星散射天空示意',
  },
  {
    id: 'mars-blue-twilight',
    group: 'inner-surface',
    category: 'surface',
    title: '好奇号 · 火星蓝日出',
    meta: '火星 · 2026-06-15',
    subtitle: '火星地表 · 2026-06-15 06:54 UTC',
    bodyId: 'mars',
    siteId: 'mars',
    date: '2026-06-15T06:54:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '2.54° 低阳跃出河道，蓝晕映衬红尘天',
    summary: '火星南半球盛夏，太阳从盖迪兹谷东偏南开阔河道地平线升至 2.54°，微尘前向米氏散射在日盘周围绽放清冷蓝晕，高空水冰薄云被斜阳点亮；切倒放可观看蓝日落与渐进红尘暮光。',
    provenance: 'NASA / JPL PIA26410 实拍拼接 · 火星蓝日出/暮光散射与高空薄云为程序示意',
  },
  {
    id: 'mercury-pole-horizon',
    group: 'inner-surface',
    category: 'surface',
    title: '水星北极 · 擦边巨日',
    meta: '水星 · 2026-08-15',
    subtitle: '水星北极 · 2026-08-15 12:00 UTC',
    bodyId: 'mercury',
    siteId: 'mercury-pole',
    date: '2026-08-15T12:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'surface',
    brief: '1.7° 巨大太阳贴地平线绕行',
    summary: '水星近日点前后，视直径达 1.73° 的太阳仅高出北极地平线 2.0°，浅坑内部终年不见阳光。',
    provenance: 'Astronomy Engine + IAU 水星 3:2 自转共振 · 地貌为艺术重建',
  },
  {
    id: 'mercury-double-sunrise',
    group: 'inner-surface',
    category: 'surface',
    title: '水星赤道 · 二次日出',
    meta: '水星 · 2027-05-01',
    subtitle: '水星赤道 · 2027-05-01 06:00 UTC',
    bodyId: 'mercury',
    siteId: 'mercury-double-sunrise',
    date: '2027-05-01T06:00:00Z',
    playing: false,
    speed: 100000,
    cameraMode: 'surface',
    brief: '地平线上出现第一段日面，随后沉下并再升起',
    summary: '近日点附近水星的公转暂时快过它的自转。东侧地平线上露出的太阳会在 5 月 6 日重新沉下，5 月 11 日世界时再升起。',
    provenance: 'Astronomy Engine + JPL Horizons 交叉核对 · 地貌为艺术重建',
  },
  {
    id: 'bennu-nightingale',
    group: 'inner-surface',
    category: 'surface',
    title: '本努 · 夜莺采样区',
    meta: '本努 · 2020-10-20',
    subtitle: '本努 · 2020-10-20 17:30 UTC',
    bodyId: 'bennu',
    siteId: 'bennu',
    date: '2020-10-20T17:30:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '在任务采样当天望向夜莺岩块和细粒区',
    summary: '数字形状内核给出从拟定观景眼高可见的天际线，PolyCam 影像提供碎石材质参考。',
    provenance: 'OSIRIS-REx 任务星历、PCK、OLA 数字形状内核 · 材质为艺术重建',
  },
  {
    id: 'comet-abydos',
    group: 'inner-surface',
    category: 'surface',
    title: '67P 彗星 · 菲莱最终落点',
    meta: '67P 彗星 · 2014-11-12',
    subtitle: 'Abydos · 2014-11-12 17:31 UTC',
    bodyId: 'comet-67p',
    siteId: 'comet-67p',
    date: '2014-11-12T17:31:17Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '从罗塞塔测绘的彗核小叶望出岩缝',
    summary: '时刻取菲莱在 Abydos 停稳的时间。工作使用 Cheops 姿态的日期外推，太阳方向为近似。',
    provenance: '罗塞塔形状内核、CIVA 影像与 JPL Horizons · 材质为艺术重建',
  },
  {
    id: 'venus-venera13',
    group: 'inner-surface',
    category: 'surface',
    title: '金星 13 号 · 硫酸云地表',
    meta: '金星 · 2026-12-11',
    subtitle: '金星地表 · 2026-12-11 06:00 UTC',
    bodyId: 'venus',
    siteId: 'venus',
    date: '2026-12-11T06:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'surface',
    brief: '浓密硫酸云把阳光散成炽热赭黄',
    summary: '参考 1982 年金星 13 号着陆区重建的层状岩板地貌，正午浓厚硫酸云只透出均匀赭黄漫射光。',
    provenance: '金星 13 号实拍参考 AI 重绘 · 浓云漫射大气为展示近似',
  },

  // ── 深空着陆 (8) ────────────────────────────────────────────────
  {
    id: 'io-subjovian-sky',
    group: 'outer-surface',
    category: 'surface',
    title: '木卫一 · 天顶巨型木星',
    meta: '木卫一 · 2026-09-13',
    subtitle: '木卫一地表 · 2026-09-13 20:49 UTC',
    bodyId: 'io',
    siteId: 'io-subjovian',
    date: '2026-09-13T20:48:57Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '次木星点火山口，19° 木星悬头顶',
    summary: '站在木卫一次木星点硫质火山口边缘，视直径 19.1° 的木星几乎固定在天顶 89.7° 高处。',
    provenance: 'Astronomy Engine 伽利略卫星模型 · 火山地貌与熔岩裂隙为艺术重建',
  },
  {
    id: 'europa-subjovian-sky',
    group: 'outer-surface',
    category: 'surface',
    title: '木卫二 · 冰脊仰望木星',
    meta: '木卫二 · 2026-09-12',
    subtitle: '木卫二地表 · 2026-09-12 12:00 UTC',
    bodyId: 'europa',
    siteId: 'europa-subjovian',
    date: '2026-09-12T12:00:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '双脊冰原正上方，12° 木星恒悬天顶',
    summary: '站在木卫二次木星点双脊冰原上，12.0° 宽的木星高悬 87.5° 近天顶，每圈公转都会迎来木星日食。',
    provenance: 'Astronomy Engine 伽利略卫星模型 · 冰原双脊为艺术重建',
  },
  {
    id: 'enceladus-south-surface',
    group: 'outer-surface',
    category: 'surface',
    title: '土卫二南极 · 虎纹与土星',
    meta: '土卫二 · 2032-08-15',
    subtitle: '土卫二地表 · 2032-08-15 06:00 UTC',
    bodyId: 'enceladus',
    siteId: 'enceladus',
    date: '2032-08-15T06:00:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '冰粒喷流升空，28° 土星低悬天际',
    summary: '土星南至点日照洒在南极虎纹冰原上，冰粒喷流向星空升起，视直径 28.2° 的土星低悬 12.4°。',
    provenance: '本地 JPL SAT441 星历 · 虎纹裂缝与冰喷流为卡西尼资料艺术重建',
  },
  {
    id: 'titan-huygens-surface',
    group: 'outer-surface',
    category: 'surface',
    title: '土卫六 · 惠更斯雾霾平原',
    meta: '土卫六 · 2026-09-20',
    subtitle: '土卫六地表 · 2026-09-20 12:00 UTC',
    bodyId: 'titan',
    siteId: 'titan',
    date: '2026-09-20T12:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'surface',
    brief: '浓厚橙色大气与冰卵石，外太阳系唯一着陆',
    summary: '惠更斯号着陆区午后，浓厚橙色雾霾遮住星空与土星，水冰卵石散落在暗色烃沉积平原上。',
    provenance: '本地 JPL SAT441 星历 · 依据惠更斯号照片特征艺术重建，大气散射为示意',
  },
  {
    id: 'iapetus-open-rings',
    group: 'outer-surface',
    category: 'surface',
    title: '土卫八 · 大张角土星环',
    meta: '土卫八 · 2031-05-01',
    subtitle: '土卫八地表 · 2031-05-01 12:00 UTC',
    bodyId: 'iapetus',
    siteId: 'iapetus',
    date: '2031-05-01T12:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'surface',
    brief: '15° 倾角独享 −15.6° 受光大张角光环',
    summary: '借助土卫八相对土星赤道约 15° 的轨道倾角，在土星南至点迎来 −15.6° 大张角受光环面，卡西尼暗区与水冰交界处同时可见。',
    provenance: '本地 JPL SAT441（NAIF 608）真实星历 · 卡西尼号地貌参考艺术重建',
  },
  {
    id: 'miranda-summer-2085',
    group: 'outer-surface',
    category: 'surface',
    title: '天卫五 · 2085 断崖极昼',
    meta: '天卫五 · 2085-06-15',
    subtitle: '天卫五地表 · 2085-06-15 12:00 UTC',
    bodyId: 'miranda',
    siteId: 'miranda',
    date: '2085-06-15T12:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'surface',
    brief: '天王星 98° 倾角，数十年一遇极昼高阳',
    summary: '天王星 98° 躺倒自转带来数十年一季：与 2026 年终日极夜相反，2085 年维罗纳断崖正午太阳升至高空。',
    provenance: '本地 JPL URA184 星历 · 旅行者 2 号地貌参考艺术重建',
  },
  {
    id: 'triton-neptune-sky',
    group: 'outer-surface',
    category: 'surface',
    title: '海卫一南极 · 蔚蓝海王星',
    meta: '海卫一 · 2026-09-26',
    subtitle: '海卫一地表 · 2026-09-26 22:00 UTC',
    bodyId: 'triton',
    siteId: 'triton',
    date: '2026-09-26T22:00:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'surface',
    brief: '南纬 60° 氮冰原，8° 海王星悬北天',
    summary: '站在南纬 60° 氮冰原望向北方，视直径约 8° 的海王星悬于 29.8° 仰角，与地平线近 30° 的太阳交相照亮冰原。',
    provenance: '本地 JPL NEP098（DE442）真实星历 · 旅行者 2 号地貌参考艺术重建',
  },
  {
    id: 'charon-pluto-sky',
    group: 'outer-surface',
    category: 'surface',
    title: '冥卫一峡谷 · 仰望冥王星',
    meta: '冥卫一 · 2026-09-19',
    subtitle: '冥卫一地表 · 2026-09-19 22:49 UTC',
    bodyId: 'charon',
    siteId: 'charon',
    date: '2026-09-19T22:49:00Z',
    playing: false,
    speed: 1000,
    cameraMode: 'surface',
    brief: '互相潮汐锁定，7.2° 冥王星恒悬天顶',
    summary: '站在冥卫一赤道冰质峡谷带，视直径 7.2° 的冥王星高悬 87.5° 天顶几乎一动不动。',
    provenance: '本地 JPL PLU060 真实星历 · 新视野号地貌描述艺术重建',
  },
  {
    id: 'mimas-herschel-saturn',
    group: 'outer-surface',
    category: 'surface',
    title: '土卫一 · 赫歇尔坑竖环土星',
    meta: '土卫一 · 2031-05-01',
    subtitle: '土卫一地表 · 2031-05-01 07:40 UTC',
    bodyId: 'mimas',
    siteId: 'mimas',
    date: '2031-05-01T07:40:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '37° 土星半埋坑壁，95° 光环竖劈苍穹',
    summary: '站在赫歇尔巨坑东壁缺口，视直径 37.3° 的土星半埋在地平线下，跨度近 95° 的光环近乎垂直地从土星腰部直刺太空。',
    provenance: '本地 JPL SAT441（NAIF 601）真实星历 · 卡西尼号地貌艺术重建',
  },
  {
    id: 'pan-encke-gap-rings',
    group: 'outer-surface',
    category: 'surface',
    title: '土卫十八 · 恩克缝内 360° 环墙',
    meta: '土卫十八 · 2031-05-01',
    subtitle: '土卫十八地表 · 2031-05-01 07:52 UTC',
    bodyId: 'pan',
    siteId: 'pan',
    date: '2031-05-01T07:52:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '置身 A 环恩克缝，52° 土星与近距冰墙',
    summary: '立于土卫十八光滑的飞碟赤道裙边之上，视直径 51.7° 的扁球土星压向地平线，162 公里外的恩克缝 A 环冰墙 360° 环绕周身。',
    provenance: '本地 JPL SAT415（NAIF 618）真实星历 · 401 分区实测环系全天解析渲染',
  },
  {
    id: 'amalthea-crimson-jupiter',
    group: 'outer-surface',
    category: 'surface',
    title: '木卫五 · 暗红峡谷半埋木星',
    meta: '木卫五 · 2026-09-14',
    subtitle: '木卫五地表 · 2026-09-14 05:56 UTC',
    bodyId: 'amalthea',
    siteId: 'amalthea',
    date: '2026-09-14T05:56:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '铁锈红绝壁峡谷，45° 巨木星半沉地平线',
    summary: '站在太阳系最红天体之一的暗红绝壁峡谷，视直径 45.2° 的巨型木星半埋在锯齿地平线下喷涌升起。',
    provenance: '本地 JPL JUP365（NAIF 505）真实星历 · 伽利略号地貌艺术重建',
  },
  {
    id: 'metis-giant-jupiter',
    group: 'outer-surface',
    category: 'surface',
    title: '木卫十六 · 66° 半壁苍穹木星',
    meta: '木卫十六 · 2026-09-14',
    subtitle: '木卫十六地表 · 2026-09-14 15:32 UTC',
    bodyId: 'metis',
    siteId: 'metis',
    date: '2026-09-14T15:32:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '太阳系最大主星压迫感，风暴墙涌出岩峡',
    summary: '紧贴木星主环的木卫十六上，视直径高达 66.2° 的巨型木星半埋在暗岩裂峡之下，每 7 小时公转即经历一次木星日食。',
    provenance: '本地 JPL JUP365（NAIF 516）真实星历 · 低重力小卫星地貌艺术重建',
  },
  {
    id: 'ganymede-auroral-valley',
    group: 'outer-surface',
    category: 'surface',
    title: '木卫三 · 极光冰谷与低空木星',
    meta: '木卫三 · 2026-09-14 · 示意',
    subtitle: '木卫三地表 · 2026-09-14 10:00 UTC',
    bodyId: 'ganymede',
    siteId: 'ganymede',
    date: '2026-09-14T10:00:00Z',
    playing: true,
    speed: 1000,
    cameraMode: 'surface',
    schematic: true,
    brief: '太阳系唯一卫星地表极光，7.5° 木星贴谷口',
    summary: '站在伽利略暗区东缘俯瞰明亮沟槽冰谷，木星低悬东方谷口，随木星 9.925 小时磁层周期摇摆的极光在冰谷上空流淌。',
    provenance: 'Astronomy Engine IMCCE L1.2 · 极光可见光彩幕为科普视觉增强',
  },
  {
    id: 'haumea-sky-ring',
    group: 'outer-surface',
    category: 'surface',
    title: '妊神星 · 180° 银环与极速星海',
    meta: '妊神星 · 2026-09-15 · 示意',
    subtitle: '妊神星地表 · 2026-09-15 02:16 UTC',
    bodyId: 'haumea',
    siteId: 'haumea',
    date: '2026-09-15T02:16:00Z',
    playing: true,
    speed: 500,
    cameraMode: 'surface',
    schematic: true,
    brief: '洁白晶冰丘陵仰望横空冰环与本星暗影',
    summary: '站在柯伊伯带结晶水冰丘陵，纤细明亮的赤道冰环横跨 180° 深空并映出妊神星椭球阴影，3.9 小时自转带动星海疾速流转。',
    provenance: 'Horizons SPK 日心轨道 · Ortiz et al. (2017) 掩星环系与自转示意',
  },
  {
    id: 'proteus-cobalt-neptune',
    group: 'outer-surface',
    category: 'surface',
    title: '海卫八 · 炭黑绝壁望深蓝海王星',
    meta: '海卫八 · 2026-09-15',
    subtitle: '海卫八地表 · 2026-09-15 06:10 UTC',
    bodyId: 'proteus',
    siteId: 'proteus',
    date: '2026-09-15T06:10:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '24° 钴蓝巨星半埋焦黑多面体悬崖',
    summary: '站在反照率不足 10% 的炭黑多面体断崖缺口，视直径 24.2° 的深蓝海王星半埋在漆黑地平线上，视面积是海卫一所见的九倍。',
    provenance: '本地 JPL NEP098（NAIF 808）真实星历 · 旅行者 2 号地貌艺术重建',
  },
  {
    id: 'hyperion-chaotic-sky',
    group: 'outer-surface',
    category: 'surface',
    title: '土卫七 · 蜂窝海绵与混沌天穹',
    meta: '土卫七 · 2031-06-02 · 示意',
    subtitle: '土卫七地表 · 2031-06-02 20:00 UTC',
    bodyId: 'hyperion',
    siteId: 'hyperion',
    date: '2031-06-02T20:00:00Z',
    playing: true,
    speed: 5000,
    cameraMode: 'surface',
    schematic: true,
    brief: '多孔海绵深坑仰望无规律翻滚的土星与光环',
    summary: '立于多孔蜂窝深坑冰脊，2031 年大张角土星与光环在 5k× 流速下随混沌翻滚在坑缘毫无规律地翻转倒挂。',
    provenance: '本地 JPL SAT441（NAIF 607）真实星历 · 特征周期约 13 天翻滚示意',
  },
  {
    id: 'vesta-rheasilvia-peak',
    group: 'inner-surface',
    category: 'surface',
    title: '灶神星 · 22 公里雷亚西尔维亚巨峰',
    meta: '灶神星 · 2026-09-15',
    subtitle: '灶神星地表 · 2026-09-15 02:52 UTC',
    bodyId: 'vesta',
    siteId: 'vesta',
    date: '2026-09-15T02:52:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '太阳系最高山峰之一俯瞰 505 km 超级盆地',
    summary: '南半球夏季斜阳照亮雷亚西尔维亚 22 公里中央峰陡壁与 505 公里巨型盆地的亮暗滑塌条纹，5.34 小时极速自转带动晨昏光影飞驰。',
    provenance: 'Horizons SPK 日心轨道 · 黎明号灶神星南极测绘艺术重建',
  },
  {
    id: 'ariel-kachina-uranus',
    group: 'outer-surface',
    category: 'surface',
    title: '天卫一 · 卡奇纳裂谷望天王星',
    meta: '天卫一 · 2030-06-16',
    subtitle: '天卫一地表 · 2030-06-16 18:00 UTC',
    bodyId: 'ariel',
    siteId: 'ariel',
    date: '2030-06-16T18:00:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '15.3° 淡青天王星与暗环悬于晶冰大峡谷上空',
    summary: '站在天卫一 22°N / 50°E 冰裂谷崖畔，2030 年天王星北半球受照季让 15.3° 宽的天王星高悬 37.2° 天穹，纵贯暗环与明朗冰谷相映。',
    provenance: '本地 JPL URA184（NAIF 701）真实星历 · 旅行者 2 号地貌艺术重建',
  },
  {
    id: 'dione-eurotas-saturn',
    group: 'outer-surface',
    category: 'surface',
    title: '土卫四 · 亮冰断崖与大张角土星',
    meta: '土卫四 · 2031-05-01',
    subtitle: '土卫四地表 · 2031-05-01 16:00 UTC',
    bodyId: 'dione',
    siteId: 'dione',
    date: '2031-05-01T16:00:00Z',
    playing: false,
    speed: 500,
    cameraMode: 'surface',
    brief: '17.8° 巨型土星与大张角光环压过银白冰壁',
    summary: '立于土卫四亮纹断层冰崖前，2031 年土星南至点附近可见 17.8° 宽的土星与大张角亮环悬于 36.0° 仰角。',
    provenance: '本地 JPL SAT441（NAIF 604）真实星历 · 卡西尼号地貌艺术重建',
  },
  {
    id: 'earth-tromso-aurora',
    group: 'inner-surface',
    category: 'surface',
    title: '特罗姆瑟 · 北极峡湾冬至极光夜',
    meta: '地球 · 2026-12-21 · 示意',
    subtitle: '地球地表 · 2026-12-21 22:00 UTC',
    bodyId: 'earth',
    siteId: 'earth-aurora',
    date: '2026-12-21T22:00:00Z',
    playing: true,
    speed: 1000,
    cameraMode: 'surface',
    schematic: true,
    brief: '极夜雪峰上空，氧绿地磁极光随星空漫舞',
    summary: '2026 年冬至子夜的特罗姆瑟冰峡湾，太阳深潜地平线下 43°，22 层三维氧绿/氧红地磁极光光幕在真实星空与雪峰间流淌。',
    provenance: 'Astronomy Engine 地球自转与星空 · 极光形态与强弱为科普示意',
  },
]);

export function momentById(id) {
  return CELESTIAL_MOMENTS.find((entry) => entry.id === id) || null;
}

export function pickRandomMoment({ group = 'all', excludeId = null, random = Math.random } = {}) {
  const inGroup = group && group !== 'all'
    ? CELESTIAL_MOMENTS.filter((entry) => entry.group === group)
    : CELESTIAL_MOMENTS;
  const source = inGroup.length ? inGroup : CELESTIAL_MOMENTS;
  if (!source.length) return null;
  const candidates = excludeId && source.length > 1
    ? source.filter((entry) => entry.id !== excludeId)
    : source;
  const r = Number(random());
  const index = Math.min(candidates.length - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * candidates.length)));
  return candidates[index] || null;
}

/**
 * Compute an optimal world-space camera offset vector for an orbital moment,
 * derived directly from the live physical frame and body world transform.
 */
export function computeMomentCameraOffset({ moment, body, frame, baseDistance }) {
  if (!moment || !body || !frame) return null;
  body.mesh.updateWorldMatrix(true, false);
  const sun = body.sunDirection?.clone().normalize() || new THREE.Vector3(1, 0, 0);

  if (moment.cameraMode === 'lunar-shadow') {
    // A straight Sun–Earth viewpoint can put the magnified Moon between
    // the observer and Earth on narrow screens. Only move the camera.
    const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), sun).normalize();
    return sun.addScaledVector(side, -.76).setLength(baseDistance * .89);
  }
  if (moment.cameraMode === 'from-earth') {
    const earth = frame.bodies.get('earth'), target = frame.bodies.get(body.id);
    if (earth && target) return earth.positionKm.clone().sub(target.positionKm)
      .applyMatrix3(skyRotation(frame.time.astronomy)).setLength(baseDistance);
  }

  if (moment.cameraMode === 'shadow-transit' && (moment.transitMoons?.length || moment.transitMoon)) {
    const parentState = frame.bodies.get(body.id);
    const sunState = frame.bodies.get('sun');
    const moonIds = moment.transitMoons?.length ? moment.transitMoons : [moment.transitMoon];
    if (parentState && sunState) {
      const axes = physicalAxes(body.id);
      const rotation = physicalGeometryRotation(parentState.orientation);
      const combined = new THREE.Vector3();
      let hitCount = 0;
      for (const moonId of moonIds) {
        const moonState = frame.bodies.get(moonId);
        if (!moonState) continue;
        const transit = computeMoonTransit({
          sunPositionKm: sunState.positionKm,
          parentPositionKm: parentState.positionKm,
          moonPositionKm: moonState.positionKm,
          parentAxesKm: axes,
          parentRotation: rotation,
          moonRadiusKm: physicalData[moonId].radiusKm,
          sunRadiusKm: physicalData.sun.radiusKm,
        });
        if (transit) {
          const worldHit = transit.centerGeometry.clone().applyMatrix4(body.mesh.matrixWorld);
          combined.add(worldHit.sub(body.root.position).normalize());
          hitCount++;
        }
      }
      if (hitCount > 0) {
        const outDir = combined.normalize();
        // Frame slightly toward sunlight so both shadow umbra and foreground transit moon sit cleanly in view.
        let viewDir = outDir.clone().multiplyScalar(0.84).addScaledVector(sun, 0.24).normalize();
        // When a central transit sits nearly dead-subsolar (such as Triton on Neptune in 2046),
        // offset the distant sightline by ~1.7 deg so the foreground moon disc and its dark umbra
        // sit cleanly side-by-side inside the sunlit globe instead of occulting each other.
        if (body.id === 'neptune' && viewDir.dot(sun) > 0.9994) {
          const north = new THREE.Vector3(0, 1, 0).applyQuaternion(
            body.tilted.getWorldQuaternion(new THREE.Quaternion()),
          );
          const side = new THREE.Vector3().crossVectors(north, sun).normalize();
          viewDir = sun.clone().addScaledVector(side, 0.028).addScaledVector(north, 0.010).normalize();
        }
        return viewDir.multiplyScalar(baseDistance * (body.id === 'saturn' ? 0.72 : 0.80));
      }
    }
  }

  if (moment.cameraMode === 'titan-glint' && moment.glintTarget) {
    const localNormal = geographicNormal(moment.glintTarget.latitude, moment.glintTarget.longitude);
    const worldNormal = localNormal.clone().transformDirection(body.mesh.matrixWorld).normalize();
    if (worldNormal.dot(sun) > 0) {
      // Exact specular reflection ray originating at the finite-radius sea point so
      // normalize(cameraPosition - vTitanPosition) aligns to 0 deg inside the +/-2 deg cone.
      const mirrorView = sun.clone().negate().reflect(worldNormal).normalize();
      if (mirrorView.dot(worldNormal) > 0.05) {
        const surfaceWorld = localNormal.clone().applyMatrix4(body.mesh.matrixWorld);
        const surfaceOffset = surfaceWorld.sub(body.root.position);
        return surfaceOffset.addScaledVector(mirrorView, baseDistance * 0.84);
      }
    }
  }

  if (moment.cameraMode === 'ring-shadow') {
    const localSun = sun.clone().transformDirection(body.mesh.matrixWorld.clone().invert()).normalize();
    const anchor = ringShadowAnchor(localSun, body.shape);
    if (anchor) {
      const worldDir = anchor.clone().transformDirection(body.mesh.matrixWorld).normalize();
      const north = new THREE.Vector3(0, 1, 0).applyQuaternion(
        body.tilted.getWorldQuaternion(new THREE.Quaternion()),
      );
      const side = Math.sign(north.dot(sun)) || 1;
      const viewDir = worldDir.multiplyScalar(0.76).addScaledVector(sun, 0.34).addScaledVector(north, side * 0.38).normalize();
      return viewDir.multiplyScalar(baseDistance * 0.92);
    }
  }

  if (moment.cameraMode === 'ring-edge') {
    const north = new THREE.Vector3(0, 1, 0).applyQuaternion(
      body.tilted.getWorldQuaternion(new THREE.Quaternion()),
    );
    const tangent = new THREE.Vector3().crossVectors(north, sun).normalize();
    const viewDir = sun.clone().multiplyScalar(0.82).addScaledVector(tangent, 0.45).addScaledVector(north, 0.14).normalize();
    return viewDir.multiplyScalar(baseDistance * 0.94);
  }

  if (moment.cameraMode === 'north-pole') {
    const north = new THREE.Vector3(0, 1, 0).applyQuaternion(
      body.tilted.getWorldQuaternion(new THREE.Quaternion()),
    );
    const viewDir = north.clone().multiplyScalar(0.86).addScaledVector(sun, 0.44).normalize();
    return viewDir.multiplyScalar(baseDistance * 0.78);
  }

  if (moment.cameraMode === 'pole-rings') {
    const north = new THREE.Vector3(0, 1, 0).applyQuaternion(
      body.tilted.getWorldQuaternion(new THREE.Quaternion()),
    );
    const side = new THREE.Vector3().crossVectors(north, sun);
    if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
    side.normalize();
    const viewDir = north.clone().multiplyScalar(0.72).addScaledVector(sun, 0.46).addScaledVector(side, 0.34).normalize();
    return viewDir.multiplyScalar(baseDistance * 0.92);
  }

  if (moment.cameraMode === 'south-pole') {
    const north = new THREE.Vector3(0, 1, 0).applyQuaternion(
      body.tilted.getWorldQuaternion(new THREE.Quaternion()),
    );
    const side = new THREE.Vector3().crossVectors(north, sun);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const viewDir = north.clone().multiplyScalar(-0.40).addScaledVector(side, 0.84).addScaledVector(sun, -0.22).normalize();
    return viewDir.multiplyScalar(baseDistance * 0.82);
  }

  if (moment.cameraMode === 'night-side') {
    const north = new THREE.Vector3(0, 1, 0).applyQuaternion(
      body.tilted.getWorldQuaternion(new THREE.Quaternion()),
    );
    const side = new THREE.Vector3().crossVectors(north, sun).normalize();
    const viewDir = sun.clone().multiplyScalar(-0.88).addScaledVector(side, 0.24).addScaledVector(north, 0.26).normalize();
    return viewDir.multiplyScalar(baseDistance * 0.92);
  }

  if (moment.cameraMode === 'sunspot') {
    const anchor = primarySunspotAnchor(frame.date);
    if (anchor) {
      const worldDir = anchor.viewDirection.clone().transformDirection(body.mesh.matrixWorld).normalize();
      return worldDir.multiplyScalar(baseDistance * 0.86);
    }
  }

  return null;
}

/**
 * Scan forward from `fromDate` using live Astronomy Engine / physicalState ephemerides
 * to locate the next real Galilean moon shadow transit across Jupiter's cloud tops.
 */
export function findNextJupiterShadowTransit(fromDate, provider = physicalState, {
  horizonHours = 96,
  stepMinutes = 15,
} = {}) {
  const startMs = fromDate instanceof Date ? fromDate.getTime() : Number(fromDate);
  if (!Number.isFinite(startMs)) return null;
  const axes = physicalAxes('jupiter');
  const sunRadiusKm = physicalData.sun.radiusKm;
  const moons = MOON_TRANSIT_SYSTEMS.jupiter;
  const stepMs = stepMinutes * 60000;
  const totalSteps = Math.ceil((horizonHours * 3600000) / stepMs);

  let coarseHit = null;
  for (let i = 1; i <= totalSteps; i++) {
    const t = startMs + i * stepMs;
    const frame = provider.frame(new Date(t));
    const jupiter = frame.bodies.get('jupiter');
    const sun = frame.bodies.get('sun');
    if (!jupiter || !sun) continue;
    const rotation = physicalGeometryRotation(jupiter.orientation);
    for (const moonId of moons) {
      const moon = frame.bodies.get(moonId);
      if (!moon) continue;
      const g = computeMoonTransit({
        sunPositionKm: sun.positionKm,
        parentPositionKm: jupiter.positionKm,
        moonPositionKm: moon.positionKm,
        parentAxesKm: axes,
        parentRotation: rotation,
        moonRadiusKm: physicalData[moonId].radiusKm,
        sunRadiusKm,
      });
      if (!g) continue;
      const incidence = -g.normalLocal.dot(g.axisLocal);
      if (incidence > 0.65) {
        coarseHit = { t, moonId, incidence, geometry: g };
        break;
      }
    }
    if (coarseHit) break;
  }
  if (!coarseHit) return null;

  // Refine within +/- 60 minutes at 2-minute steps to pick peak central-disc visibility.
  let best = coarseHit;
  for (let offset = -60; offset <= 60; offset += 2) {
    const t = coarseHit.t + offset * 60000;
    if (t <= startMs) continue;
    const frame = provider.frame(new Date(t));
    const jupiter = frame.bodies.get('jupiter');
    const sun = frame.bodies.get('sun');
    const moon = frame.bodies.get(coarseHit.moonId);
    if (!jupiter || !sun || !moon) continue;
    const rotation = physicalGeometryRotation(jupiter.orientation);
    const g = computeMoonTransit({
      sunPositionKm: sun.positionKm,
      parentPositionKm: jupiter.positionKm,
      moonPositionKm: moon.positionKm,
      parentAxesKm: axes,
      parentRotation: rotation,
      moonRadiusKm: physicalData[coarseHit.moonId].radiusKm,
      sunRadiusKm,
    });
    if (!g) continue;
    const incidence = -g.normalLocal.dot(g.axisLocal);
    if (incidence > best.incidence) best = { t, moonId: coarseHit.moonId, incidence, geometry: g };
  }

  const moonNames = { io: '木卫一', europa: '木卫二', ganymede: '木卫三', callisto: '木卫四' };
  const iso = new Date(best.t).toISOString();
  return {
    id: `live-jupiter-${best.moonId}-${best.t}`,
    group: 'transit',
    category: 'orbit',
    title: `${moonNames[best.moonId] || best.moonId} 影凌木星`,
    meta: `木星 · ${iso.slice(0, 10)}`,
    subtitle: `木星 · ${iso.replace('T', ' ').slice(0, 16)} UTC`,
    bodyId: 'jupiter',
    date: iso,
    playing: false,
    speed: 1000,
    cameraMode: 'shadow-transit',
    transitMoon: best.moonId,
    umbraKm: Math.round(best.geometry.shadowDiameterKm),
    incidence: best.incidence,
    brief: `实时检出：本影约 ${Math.round(best.geometry.shadowDiameterKm)} km 宽`,
    summary: `由当前模拟日期向后实时检索得到：${moonNames[best.moonId]}正在木星云顶投下约 ${Math.round(best.geometry.shadowDiameterKm)} km 宽的本影。`,
    provenance: 'Astronomy Engine IMCCE L1.2 实时星历检索',
  };
}
