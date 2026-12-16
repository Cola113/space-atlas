import { frontierBodies } from './frontier-bodies.js';
import { resolvePhysicalFacts } from './catalog-facts.js';
import { physicalDefinitions } from './physics/definitions.js';
import { bodyModels } from './body-models.js';

const rock = {
  high: null,
  closeName: "拉近看细节",
};
const mk2Designation = "S/2015 (136472) 1";

const catalogSatellite = (body) => ({
  ...rock,
  group: "moons",
  ...body,
});

const artisticTextures = new Set([
  "miranda", "phoebe", "ariel", "umbriel", "titania", "oberon", "hyperion", "proteus",
  "makemake", "haumea", "eris", "deimos", "amalthea", "thebe", "adrastea", "metis",
  "himalia", "janus", "epimetheus", "prometheus", "pandora", "atlas", "pan", "nereid",
  "styx", "nix", "kerberos", "hydra",
  "hiiaka", "namaka", "dysnomia",
]);

export const additionalBodies = [
  ...frontierBodies,
  {
    ...rock, id:'bennu', name:'本努', english:'BENNU', category:'近地小行星',
    color:'#656561', baseTexture:'bennu-grey.webp', radius:.12, orbit:19.6, crossingOrbit:true,
    description:'OSIRIS-REx 从这颗近地小行星带回了碳质样本，近距测绘揭示其表面覆盖大小不一的岩块。',
    facts:[['physical:radius'],['physical:orbit','年'],['physical:spin'],['探测任务','OSIRIS-REx','']],
    feature:'夜莺采样区', featureText:'采样器在北半球的 Hokioi 坑短暂接触并收集样本。总览网格来自 OLA 激光测高数字形状内核。',
    caption:'本努', detail:'任务实测形状 · 简化网格', source:'solar-system/asteroids/101955-bennu/',
  },
  {
    ...rock, id:'comet-67p', name:'67P 彗星', english:'67P / CHURYUMOV–GERASIMENKO', category:'短周期彗星',
    color:'#817b75', baseTexture:'comet-67p-grey.webp', radius:.19, orbit:35.6, crossingOrbit:true,
    description:'罗塞塔号近距测绘的双叶彗核，菲莱着陆器在小叶的岩块间停了下来。',
    facts:[['physical:radius'],['physical:orbit','年'],['physical:spin'],['探测任务','罗塞塔号／菲莱','']],
    feature:'菲莱最终落点', featureText:'菲莱在数次触地后停在 Abydos。总览使用罗塞塔任务数字形状内核的双叶网格。',
    caption:'67P 彗星', detail:'任务实测形状 · 简化网格', source:'solar-system/comets/67p-churyumov-gerasimenko/',
  },
  {
    ...rock,
    id: "pluto",
    body: "Pluto",
    name: "冥王星",
    english: "PLUTO",
    category: "柯伊伯带 / 矮行星",
    group: "others",
    color: "#c9b8a8",
    texture: "pluto",
    baseTexture: "completed/pluto-2048.webp",
    high: "completed/pluto-4096.webp",
    radius: 0.7,
    orbit: 72,
    viewUv: [0.51, 0.6],
    description:
      "海王星之外的冰质世界。明亮的氮冰平原与深色高地相邻，冥卫一与它共同绕着两者之间的质心运行。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "年"],
      ["区域", "柯伊伯带", ""],
      ["分类", "矮行星", ""],
    ],
    feature: "氮冰平原与冰山",
    featureText:
      "斯普特尼克平原的氮冰在漫长时间尺度上缓慢流动，水冰构成坚硬的山地。",
    caption: "冥王星冰原",
    detail: "新视野号 300m 实测影像 / AI 远距增强与南半球补绘",
    source: "dwarf-planets/pluto/facts/",
  },
  {
    ...rock,
    id: "ceres",
    name: "谷神星",
    english: "CERES",
    category: "小行星带 / 矮行星",
    group: "others",
    color: "#b3b5b1",
    texture: "ceres",
    high: "4k_ceres.jpg",
    radius: 0.46,
    orbit: 27.2,
    description:
      "小行星带中最大的天体，也是其中唯一的矮行星。灰暗的撞击地貌间，散布着醒目的明亮盐类沉积。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "年"],
      ["区域", "小行星带", ""],
      ["探测任务", "黎明号", ""],
    ],
    feature: "撞击坑与盐类亮斑",
    featureText:
      "奥卡托撞击坑中的亮斑与含盐物质有关，记录了谷神星内部水活动的历史。",
    caption: "谷神星地表",
    detail: "黎明号影像 / 撞击坑与亮斑",
    source: "dwarf-planets/ceres/facts/",
  },
  {
    ...rock,
    id: "makemake",
    name: "鸟神星",
    english: "MAKEMAKE",
    category: "柯伊伯带 / 矮行星",
    color: "#c8b8a3",
    texture: "makemake",
    radius: 0.43,
    orbit: 78,
    description: "柯伊伯带中的红色冰质矮行星。稀薄的甲烷冰和漫长的椭圆轨道，让它成为外太阳系的冷暗世界。",
    facts: [["physical:radius"], ["physical:orbit", "年"], ["区域", "柯伊伯带", ""], ["卫星", "MK2", ""]],
    feature: "甲烷冰与红色表面", featureText: "鸟神星的可见光颜色偏红，表面可能覆盖甲烷、乙烷和氮的挥发性冰。", caption: "鸟神星", detail: "遥感颜色 / 程序化补全", source: "dwarf-planets/makemake/facts/"
  },
  catalogSatellite({
    id: "mk2", name: "MK2", english: "MAKEMAKE MOON", designation: mk2Designation,
    category: "鸟神星 / 天然卫星", parent: "makemake",
    color: "#464444", texture: "mk2", baseTexture: "artistic/mk2-1024.webp", high: "artistic/mk2-4096.webp",
    radius: 0.085, orbit: 2.65,
    description: "哈勃于 2015 年拍到这颗暗淡卫星，2016 年公布发现。按低反照率估算，直径约 160–175 千米。",
    facts: [["physical:radius"], ["physical:distance"], ["physical:orbit", "天"], ["临时编号", mk2Designation, ""]],
    feature: "暗色卫星与初步轨道",
    featureText: "2016 年研究给出圆轨半长轴约 21,000 千米以上。后续哈勃档案的初步圆轨拟合给出约 22,250 千米和 18.02 天。轨道相对视线近乎侧视，三维朝向与相对主星的顺逆行仍有歧义。场景使用从投影重建的示意轨道平面与相位。",
    caption: "MK2", detail: "暗色球面示意 / 地表未测绘", source: "dwarf-planets/makemake/facts/",
  }),
  {
    ...rock,
    id: "haumea",
    name: "妊神星",
    english: "HAUMEA",
    category: "柯伊伯带 / 矮行星",
    color: "#d6d3cb",
    texture: "haumea",
    radius: 0.52,
    orbit: 84,
    description: "高速自转的椭球形矮行星，拥有环和两颗已知卫星，外形来自一次剧烈碰撞后的自转演化。",
    facts: [["physical:radius"], ["physical:orbit", "年"], ["区域", "柯伊伯带", ""], ["特殊结构", "环系", ""]],
    feature: "高速自转与环系", featureText: "妊神星不到四小时就完成一次自转，快速自转把它拉成长椭球，并伴随一圈窄环。", caption: "妊神星", detail: "遥感资料 / 程序化补全", source: "dwarf-planets/haumea/facts/"
  },
  {
    ...rock,
    id: "eris",
    name: "阋神星",
    english: "ERIS",
    category: "离散盘 / 矮行星",
    color: "#c9c9c6",
    texture: "eris",
    radius: 0.63,
    orbit: 91,
    description: "遥远而明亮的离散盘矮行星。它的表面资料有限，遥感显示冻结甲烷霜覆盖了大部分区域。",
    facts: [["physical:radius"], ["physical:orbit", "年"], ["区域", "离散盘", ""], ["卫星", "阋卫一", ""]],
    feature: "冻结甲烷霜与遥远轨道", featureText: "阋神星距离太阳极远，表面挥发物会随轨道季节凝结和升华，细节仍有待探测。", caption: "阋神星", detail: "遥感资料有限 / 程序化补全", source: "dwarf-planets/eris/facts/"
  },
  {
    ...rock,
    id: "vesta",
    name: "灶神星",
    english: "VESTA",
    category: "小行星带 / 小行星",
    group: "others",
    color: "#b5aba2",
    texture: "vesta", high: "4k_vesta.jpg",
    radius: 0.36,
    orbit: 25.6,
    description:
      "一颗保存着早期太阳系历史的岩石天体。它曾发生内部熔融，南半球的巨大撞击留下了深刻痕迹。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "年"],
      ["区域", "小行星带", ""],
      ["探测任务", "黎明号", ""],
    ],
    feature: "古老盆地与沟槽",
    featureText:
      "巨大的南极撞击盆地与环绕赤道的沟槽，见证了这颗天体的碰撞历史。",
    caption: "灶神星地貌",
    detail: "黎明号影像与 DSK 实测三维地形",
    source: "solar-system/asteroids/4-vesta/",
  },
  {
    ...rock,
    id: "moon",
    body: "Moon",
    name: "月球",
    english: "MOON",
    category: "地球 / 天然卫星",
    parent: "earth",
    color: "#c8c8c4",
    texture: "moon",
    high: "4k_moon.jpg",
    radius: 0.32,
    orbit: 3.6,
    description:
      "地球唯一的天然卫星。暗色月海与明亮高地铺展在古老地表，它的自转与公转相互同步。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "天"],
      ["所属天体", "地球", ""],
      ["自转状态", "潮汐锁定", ""],
    ],
    feature: "月海与撞击射纹",
    featureText:
      "月海是古老的玄武岩平原。晨昏线掠过时，坑壁与高地的明暗逐渐改变。",
    caption: "月球地表",
    detail: "月海 / 高地 / 撞击射纹",
    source: "moon/facts/",
  },
  {
    ...rock,
    id: "phobos",
    name: "火卫一",
    english: "PHOBOS",
    category: "火星 / 天然卫星",
    parent: "mars",
    color: "#9f9385",
    texture: "phobos",
    baseTexture: "2k_phobos.jpg",
    high: "4k_phobos.jpg",
    radius: 0.19,
    orbit: 2.25,
    description:
      "紧贴火星运行的小型卫星。它的形状不规则，巨大的斯蒂克尼撞击坑占据了表面相当大的一部分。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "小时"],
      ["所属天体", "火星", ""],
      ["自转状态", "潮汐锁定", ""],
    ],
    feature: "撞击坑与细长沟槽",
    featureText: "暗色风化层覆盖着坑洼表面。沟槽与撞击坑属于长期保存的地貌。",
    caption: "火卫一地表",
    detail: "海盗号与火星快车控网影像 / PDS 实测三维形状",
    source: "mars/moons/phobos/",
  },
  {
    ...rock,
    id: "io",
    name: "木卫一",
    english: "IO",
    category: "木星 / 火山卫星",
    parent: "jupiter",
    color: "#ded18b",
    texture: "io",
    baseTexture: "2k_io.jpg",
    high: "4k_io.jpg",
    radius: 0.43,
    orbit: 4.6,
    description:
      "太阳系火山活动最旺盛的世界。木星与其它卫星的引力拉扯使内部受热，硫质沉积染出鲜明色彩。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "天"],
      ["所属天体", "木星", ""],
      ["主要活动", "火山喷发", ""],
    ],
    feature: "火山与硫质平原",
    featureText: "火山口与熔岩不断改变局部地表，羽状喷发将物质送向高空。",
    caption: "木卫一火山世界",
    detail: "伽利略号与旅行者号 1km 实测彩色地图 / 火山为示意",
    source: "jupiter/moons/io/",
  },
  {
    ...rock,
    id: "europa",
    name: "木卫二",
    english: "EUROPA",
    category: "木星 / 冰质卫星",
    parent: "jupiter",
    color: "#d6c6ad",
    texture: "europa",
    baseTexture: "completed/europa-1920.webp",
    high: "completed/europa-3840.webp",
    radius: 0.39,
    orbit: 6.2,
    description:
      "纵横交错的暗色裂纹划过明亮冰壳。多种观测证据表明，冰层之下可能存在覆盖全球的液态海洋。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "天"],
      ["所属天体", "木星", ""],
      ["表面成分", "水冰", ""],
    ],
    feature: "冰壳裂纹与混沌地形",
    featureText:
      "裂纹、脊线和破碎冰块记录了冰壳受力与重塑的历史，短期观测中地貌保持稳定。",
    caption: "木卫二冰壳",
    detail: "探测影像 / AI 细节补绘",
    source: "jupiter/moons/europa/",
  },
  {
    ...rock,
    id: "ganymede",
    name: "木卫三",
    english: "GANYMEDE",
    category: "木星 / 冰质卫星",
    parent: "jupiter",
    color: "#b0a69b",
    texture: "ganymede",
    baseTexture: "completed/ganymede-1920.webp",
    high: "completed/ganymede-3840.webp",
    radius: 0.57,
    orbit: 8,
    description:
      "太阳系最大的卫星，比水星还大。古老暗区与年轻的沟槽亮区相互交织，它还拥有自身的磁场。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "天"],
      ["所属天体", "木星", ""],
      ["卫星大小", "最大", ""],
    ],
    feature: "明暗地形与沟槽",
    featureText:
      "暗色地形保留密集撞击坑，明亮区域中的成组沟槽反映了冰壳曾经历的变形。",
    caption: "木卫三地貌",
    detail: "探测影像 / AI 细节补绘",
    source: "jupiter/moons/ganymede/",
  },
  {
    ...rock,
    id: "callisto",
    name: "木卫四",
    english: "CALLISTO",
    category: "木星 / 冰质卫星",
    parent: "jupiter",
    color: "#9e978e",
    texture: "callisto",
    baseTexture: "repaired/callisto-2048.webp",
    high: "repaired/callisto-4096.webp",
    radius: 0.53,
    orbit: 10,
    description:
      "一颗布满撞击坑的古老卫星。明亮冰质坑壁点缀深色表面，巨大的多环盆地仍清晰可辨。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "天"],
      ["所属天体", "木星", ""],
      ["表面特征", "密集撞击坑", ""],
    ],
    feature: "多环盆地与古老冰壳",
    featureText:
      "瓦尔哈拉盆地周围的同心环结构源自巨大撞击，冰壳保存了漫长的撞击记录。",
    caption: "木卫四古老表面",
    detail: "旅行者与伽利略 1km 影像 / AI 极区缺口补绘",
    source: "jupiter/moons/callisto/",
  },
  {
    ...rock,
    id: "enceladus",
    name: "土卫二",
    english: "ENCELADUS",
    category: "土星 / 活跃冰卫星",
    parent: "saturn",
    color: "#dbe8eb",
    texture: "enceladus",
    high: "4k_enceladus.jpg",
    radius: 0.28,
    orbit: 6.3,
    description:
      "小巧而明亮的冰世界。南极裂缝喷出水蒸气和冰粒，冰壳下面存在全球性的液态海洋。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "天"],
      ["所属天体", "土星", ""],
      ["主要活动", "南极喷流", ""],
    ],
    feature: "虎纹裂缝与冰粒喷流",
    featureText:
      "南极虎纹裂缝附近的喷流持续向外输送物质，也为土星 E 环补充冰粒。",
    caption: "土卫二冰壳",
    detail: "卡西尼号地图 / 南极喷流为动态示意",
    source: "saturn/moons/enceladus/",
  },
  {
    ...rock,
    id: "titan",
    name: "土卫六",
    english: "TITAN",
    category: "土星 / 大气卫星",
    parent: "saturn",
    color: "#d6b777",
    texture: "titan",
    baseTexture: "completed/titan-2048.webp",
    high: "completed/titan-4096.webp",
    radius: 0.57,
    orbit: 9.2,
    description:
      "浓厚的氮气大气与橙色雾霾包裹着土星最大的卫星。寒冷地表有由液态甲烷和乙烷形成的湖海。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "天"],
      ["所属天体", "土星", ""],
      ["大气主要成分", "氮气", ""],
    ],
    feature: "高空雾霾与大气环流",
    featureText:
      "雾霾遮挡可见光中的地表，甲烷在大气与地面之间参与类似水循环的过程。",
    caption: "土卫六大气",
    detail: "AI 雾霾外观示意 / 非地表影像",
    closeName: "观测大气",
    source: "saturn/moons/titan/",
  },
  {
    ...rock,
    id: "triton",
    name: "海卫一",
    english: "TRITON",
    category: "海王星 / 逆行卫星",
    parent: "neptune",
    color: "#c9c5bc",
    texture: "triton",
    baseTexture: "repaired/triton-2048.webp",
    high: "repaired/triton-4096.webp",
    radius: 0.38,
    orbit: 4.4,
    viewUv: [0.49, 0.42],
    description:
      "海王星最大的卫星，沿与海王星自转相反的方向运行。冰冻表面保留着极冠、奇特地形与暗色条带。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "天"],
      ["所属天体", "海王星", ""],
      ["轨道方向", "逆行", ""],
    ],
    feature: "氮冰极冠与古老喷流痕迹",
    featureText:
      "旅行者 2 号曾观测到喷流。这里保留部分探测影像，缺测区域用 AI 示意补全。",
    caption: "海卫一冰冻表面",
    detail: "旅行者 2 号近距实测彩色地图 / AI 远距增强与北半球补绘",
    source: "neptune/moons/triton/",
  },
  {
    ...rock,
    id: "charon",
    name: "冥卫一",
    english: "CHARON",
    category: "冥王星 / 天然卫星",
    parent: "pluto",
    color: "#b9b0aa",
    texture: "charon",
    baseTexture: "repaired/charon-2048.webp",
    high: "repaired/charon-4096.webp",
    radius: 0.36,
    orbit: 2.7,
    viewUv: [0.48, 0.67],
    description:
      "冥王星最大的伴星，与冥王星互相潮汐锁定。红褐色北极区、深长峡谷和明亮平原共同构成了它的面貌。",
    facts: [
      ["physical:radius"],
      ["physical:orbit", "天"],
      ["所属天体", "冥王星", ""],
      ["自转状态", "潮汐锁定", ""],
    ],
    feature: "红色极区与巨大峡谷",
    featureText:
      "北极的深色物质与赤道附近的峡谷系统，记录了冰质表面复杂的演化历史。",
    caption: "冥卫一地表",
    detail: "新视野号 300m 实测影像 / AI 远距增强与南半球补绘",
    source: "dwarf-planets/pluto/moons/charon/",
  },
  catalogSatellite({
    id: "miranda", name: "天卫五", english: "MIRANDA", category: "天王星 / 冰质卫星", parent: "uranus", color: "#aba7a2", texture: "miranda", baseTexture: "2k_miranda.jpg",
    radius: 0.13, orbit: 3.65, description: "天王星最大的内侧卫星之一，断裂、峡谷与年轻冰质地形拼接成奇异的拼布世界。",
    facts: [["physical:radius"], ["physical:orbit", "小时"], ["所属天体", "天王星", ""], ["表面特征", "拼布地形", ""]], feature: "维罗纳断崖与拼布地形", featureText: "维罗纳断崖、科罗娜地形和深长峡谷显示出天卫五曾经历剧烈的冰壳重塑。", caption: "天卫五地表", detail: "旅行者 2 号影像 / 真实贴图", source: "uranus/moons/miranda/"
  }),
  catalogSatellite({
    id: "deimos", name: "火卫二", english: "DEIMOS", category: "火星 / 小型卫星", parent: "mars", color: "#a39588", texture: "deimos", radius: 0.09, orbit: 3.1, description: "火星外侧的小型不规则卫星，表面覆盖细碎尘土，撞击坑边缘被风化层柔化。", facts: [["physical:radius"], ["physical:orbit", "小时"], ["所属天体", "火星", ""], ["形状", "不规则", ""]], feature: "尘土覆盖的撞击坑", featureText: "火卫二比火卫一更平滑，松散尘土可能填平了部分古老撞击坑。", caption: "火卫二", detail: "探测影像 / 程序化补全", source: "mars/moons/deimos/"
  }),
  catalogSatellite({
    id: "amalthea", name: "木卫五", english: "AMALTHEA", category: "木星 / 不规则卫星", parent: "jupiter",
    color: "#b97e67", texture: "amalthea", radius: 0.14, orbit: 2.8, description: "木星最靠内的大型卫星，细长的红色身躯被撞击坑和明暗斑块覆盖。",
    facts: [["physical:radius"], ["physical:orbit", "小时"], ["所属天体", "木星", ""], ["形状", "不规则", ""]],
    feature: "红色表面与撞击坑", featureText: "木卫五的深红色调可能来自木星磁层中的物质沉积，表面还保留两座显著的撞击结构。",
    caption: "木卫五不规则地表", detail: "低分辨率探测影像 / 程序化补全", source: "jupiter/moons/amalthea/"
  }),
  catalogSatellite({
    id: "thebe", name: "木卫十四", english: "THEBE", category: "木星 / 不规则卫星", parent: "jupiter",
    color: "#a98b7c", texture: "thebe", radius: 0.105, orbit: 3.35, description: "木星内侧的一颗不规则小卫星，表面由深色撞击坑和松散碎屑组成。",
    facts: [["physical:radius"], ["physical:orbit", "小时"], ["所属天体", "木星", ""], ["形状", "不规则", ""]],
    feature: "大撞击坑与碎屑地表", featureText: "木卫十四体积虽小，却在内侧卫星群中留下了清晰的撞击痕迹。",
    caption: "木卫十四地表", detail: "伽利略号影像 / 程序化补全", source: "jupiter/moons/thebe/"
  }),
  catalogSatellite({
    id: "adrastea", name: "木卫十五", english: "ADRASTEA", category: "木星 / 环牧卫星", parent: "jupiter",
    color: "#9f9082", texture: "adrastea", radius: 0.055, orbit: 3.75, description: "贴近木星主环运行的小型牧环卫星，它不断清扫环边缘的碎屑。",
    facts: [["physical:radius"], ["physical:orbit", "小时"], ["所属天体", "木星", ""], ["作用", "牧环卫星", ""]],
    feature: "主环边缘与撞击坑", featureText: "木卫十五的轨道位于木星主环外缘附近，尺寸小到难以分辨精细地貌。",
    caption: "木卫十五", detail: "旅行者 2 号影像 / 程序化补全", source: "jupiter/moons/adrastea/"
  }),
  catalogSatellite({
    id: "metis", name: "木卫十六", english: "METIS", category: "木星 / 环牧卫星", parent: "jupiter",
    color: "#9a8a7b", texture: "metis", radius: 0.06, orbit: 4.05, description: "木星最靠内的已知卫星之一，在强烈潮汐和主环尘埃环境中运行。",
    facts: [["physical:radius"], ["physical:orbit", "小时"], ["所属天体", "木星", ""], ["作用", "主环物质源", ""]],
    feature: "主环内侧轨道", featureText: "木卫十六的撞击碎屑可能持续为木星主环补充尘埃。",
    caption: "木卫十六", detail: "伽利略号影像 / 程序化补全", source: "jupiter/moons/metis/"
  }),
  catalogSatellite({
    id: "himalia", name: "木卫六", english: "HIMALIA", category: "木星 / 外侧卫星", parent: "jupiter",
    color: "#aaa39a", texture: "himalia", radius: 0.12, orbit: 13.2, description: "木星外侧不规则卫星群中最大的成员，轨道倾角很大，表面呈中性灰色。",
    facts: [["physical:radius"], ["physical:orbit", "天"], ["所属天体", "木星", ""], ["physical:inclination"]],
    feature: "高倾角外侧轨道", featureText: "木卫六远离木星主卫星群，沿高倾角、偏心轨道缓慢运行。",
    caption: "木卫六外侧轨道", detail: "地基观测 / 程序化补全", source: "jupiter/moons/himalia/"
  }),
  ...[
    ['methone', '土卫三十二', '土卫32 墨托涅', 3.78, .035, 10, '#e4dfd3',
      '这颗外形像鸡蛋的小卫星，和一小段尘埃弧一起绕土星转。', '短短一截环弧',
      '卡西尼号拍到的尘弧只延伸约 10°。微流星体撞击卫星时溅起的碎屑，可能为环弧补充尘埃。'],
    ['pallene', '土卫三十三', '土卫33 帕勒涅', 5.02, .041, 360, '#d4caba',
      '在土卫一和土卫二之间，一道极淡的尘环沿着这颗小卫星的轨道绕土星一周。', '完整的尘环',
      '拉远看，尘埃绕土星围成一整圈。土卫三十二和四十九身边的尘埃则只占轨道的一小段。'],
    ['anthe', '土卫四十九', '土卫49 安忒', 4.22, .028, 20, '#c2c2bc',
      '这颗小卫星伴着一道约 20° 长的尘弧，弧长约为土卫三十二身边那道的两倍。', '会错开的尘弧',
      '卡西尼号曾拍到大部分尘埃跑在卫星前方。卫星在弧中的位置会变化，土卫一的引力共振可能帮助尘埃聚在一起。'],
  ].map(([id, name, aliases, orbit, radius, dustDegrees, color, description, feature, text]) => catalogSatellite({
    id, name, aliases, english: id.toUpperCase(), parent: 'saturn', category: '土星 / ' + (dustDegrees === 360 ? '尘环卫星' : '环弧卫星'),
    color, orbit, radius, dustDegrees, closeName: '对比环弧与尘环', baseTexture: 'dust/' + id + '-1024.webp', high: 'dust/' + id + '-4096.webp',
    facts: [['physical:radius'], ['physical:orbit', '小时'], ['physical:distance'], ['尘带跨度 · 约', String(dustDegrees), '°']],
    description, feature, featureText: text + ' 采用平均轨道和同步自转示意，未模拟共振和尘埃漂移。',
    caption: feature, detail: '尘带增亮加宽 · 程序化表面 · 轨道示意', source: 'saturn/moons/' + id + '/',
  })),
  catalogSatellite({
    id: "mimas", name: "土卫一", english: "MIMAS", category: "土星 / 冰质卫星", parent: "saturn", color: "#bfc5c8", texture: "mimas", baseTexture: "2k_mimas.jpg", high: "4k_mimas.jpg",
    radius: 0.115, orbit: 3.45, description: "一颗布满撞击坑的冰质小卫星，赫歇尔撞击坑几乎占据了半球。",
    facts: [["physical:radius"], ["physical:orbit", "小时"], ["所属天体", "土星", ""], ["表面成分", "水冰", ""]], feature: "赫歇尔撞击坑", featureText: "巨大的赫歇尔撞击坑让土卫一拥有类似科幻飞船的外观，坑壁高度可达数公里。", caption: "土卫一地表", detail: "卡西尼号地图 / 真实贴图", source: "saturn/moons/mimas/"
  }),
  catalogSatellite({
    id: "tethys", name: "土卫三", english: "TETHYS", category: "土星 / 冰质卫星", parent: "saturn", color: "#d1d3d1", texture: "tethys", baseTexture: "2k_tethys.jpg", high: "4k_tethys.jpg",
    radius: 0.20, orbit: 4.9, description: "明亮的冰质卫星，巨大的奥德修斯撞击坑和伊萨卡峡谷横跨其表面。",
    facts: [["physical:radius"], ["physical:orbit", "小时"], ["所属天体", "土星", ""], ["表面成分", "水冰", ""]], feature: "奥德修斯撞击坑与峡谷", featureText: "巨大的奥德修斯撞击坑和几乎环绕卫星的伊萨卡峡谷，是土卫三最醒目的地貌。", caption: "土卫三地表", detail: "卡西尼号地图 / 真实贴图", source: "saturn/moons/tethys/"
  }),
  catalogSatellite({
    id: "dione", name: "土卫四", english: "DIONE", category: "土星 / 冰质卫星", parent: "saturn", color: "#c7c8c4", texture: "dione", baseTexture: "2k_dione.jpg", high: "4k_dione.jpg",
    radius: 0.21, orbit: 5.8, description: "冰岩混合的卫星，明亮的构造条纹和古老撞击坑交织在一起。",
    facts: [["physical:radius"], ["physical:orbit", "小时"], ["所属天体", "土星", ""], ["卫星类型", "冰岩混合", ""]], feature: "亮纹与撞击坑", featureText: "土卫四背向土星的一面有大量明亮条纹，可能来自构造断裂和冰质喷出物。", caption: "土卫四地表", detail: "卡西尼号地图 / 真实贴图", source: "saturn/moons/dione/"
  }),
  catalogSatellite({
    id: "rhea", name: "土卫五", english: "RHEA", category: "土星 / 冰质卫星", parent: "saturn", color: "#c6c6bf", texture: "rhea", baseTexture: "2k_rhea.jpg", high: "4k_rhea.jpg",
    radius: 0.27, orbit: 7.3, description: "土星第二大卫星，冰质表面布满撞击坑和稀疏的亮色条纹。",
    facts: [["physical:radius"], ["physical:orbit", "小时"], ["所属天体", "土星", ""], ["表面成分", "水冰与岩石", ""]], feature: "撞击坑与亮色条纹", featureText: "土卫五的古老表面保存着密集撞击坑，背土半球可见细弱的亮色构造。", caption: "土卫五地表", detail: "卡西尼号地图 / 真实贴图", source: "saturn/moons/rhea/"
  }),
  catalogSatellite({
    id: "iapetus", name: "土卫八", english: "IAPETUS", category: "土星 / 双色卫星", parent: "saturn", color: "#8d8175", texture: "iapetus", baseTexture: "2k_iapetus.jpg", high: "4k_iapetus.jpg",
    radius: 0.26, orbit: 18.3, description: "远离土星运行的双面卫星，前进半球深暗，背土半球明亮，赤道还有显著山脊。",
    facts: [["physical:radius"], ["physical:orbit", "天"], ["所属天体", "土星", ""], ["physical:inclination"]], feature: "卡西尼区域与赤道山脊", featureText: "深暗的卡西尼区域与明亮冰质半球形成强烈双色对比，赤道山脊延伸数百公里。", caption: "土卫八双色地表", detail: "卡西尼号地图 / 真实贴图", source: "saturn/moons/iapetus/"
  }),
  catalogSatellite({
    id: "phoebe", name: "土卫九", english: "PHOEBE", category: "土星 / 逆行卫星", parent: "saturn", color: "#8d8981", texture: "phoebe", baseTexture: "2k_phoebe.jpg", radius: 0.075, orbit: 22.6,
    description: "一颗来自外太阳系的暗色逆行卫星，表面富含挥发物和密集撞击坑。", facts: [["physical:radius"], ["physical:orbit", "天"], ["所属天体", "土星", ""], ["轨道方向", "逆行", ""]], feature: "暗色撞击地表", featureText: "土卫九沿逆行轨道运行，和土星规则卫星的形成环境明显不同。", caption: "土卫九地表", detail: "卡西尼号地图 / 真实贴图", source: "saturn/moons/phoebe/"
  }),
  ...[
    ["hyperion", "土卫七", "HYPERION", 0.135, 10.8, "海绵状不规则地表", "形状高度不规则，深坑和疏松物质让土卫七像一块巨大的多孔海绵。"],
    ["janus", "土卫十", "JANUS", 0.07, 2.1, "共轨道运行", "土卫十与土卫十一共享几乎相同的轨道，每隔数年交换一次领先位置。"],
    ["epimetheus", "土卫十一", "EPIMETHEUS", 0.065, 2.13, "马蹄形共轨道", "土卫十一与土卫十的共轨道运动是太阳系中最典型的马蹄形交换。"],
    ["prometheus", "土卫十六", "PROMETHEUS", 0.055, 2.65, "F 环牧卫星", "土卫十六沿 F 环内侧运行，细长形状和撞击坑构成其主要外观。"],
    ["pandora", "土卫十七", "PANDORA", 0.05, 2.7, "F 环牧卫星", "土卫十七在 F 环外侧约束环粒，是土星环系统的外侧牧羊卫星。"],
    ["atlas", "土卫十五", "ATLAS", 0.038, 2.55, "A 环边缘牧卫星", "土卫十五贴近 A 环边缘运行，赤道隆起让它呈现飞碟般的轮廓。"],
    ["pan", "土卫十八", "PAN", 0.035, 2.52, "恩克缝牧卫星", "土卫十八在恩克缝中运行，赤道堆积的环粒形成明显的馒头状外形。"],
  ].map(([id,name,english,radius,orbit,feature,featureText]) => catalogSatellite({
    id, name, english, category: "土星 / 环卫星", parent: "saturn", color: "#aaa197", texture: id, radius, orbit,
    description: `${name}是土星环系统中的小型卫星，轨道与环粒相互作用。`, facts: [["physical:radius"], ["physical:orbit", "天"], ["所属天体", "土星", ""], ["分类", "环卫星", ""]], feature, featureText, caption: `${name}轨道`, detail: "卡西尼号影像 / 程序化补全", source: `saturn/moons/${id}/`
  })),
  ...[
    ["ariel", "天卫一", "ARIEL", "uranus", 0.16, 4.35], ["umbriel", "天卫二", "UMBRIEL", "uranus", 0.18, 5.1],
    ["titania", "天卫三", "TITANIA", "uranus", 0.23, 6.2], ["oberon", "天卫四", "OBERON", "uranus", 0.23, 7.3],
    ["nereid", "海卫二", "NEREID", "neptune", 0.11, 9.4], ["proteus", "海卫八", "PROTEUS", "neptune", 0.15, 3.2],
    ["styx", "冥卫五", "STYX", "pluto", 0.045, 4.2], ["nix", "冥卫二", "NIX", "pluto", 0.06, 5.1],
    ["kerberos", "冥卫四", "KERBEROS", "pluto", 0.035, 6.1], ["hydra", "冥卫三", "HYDRA", "pluto", 0.065, 7.0],
  ].map(([id,name,english,parent,radius,orbit]) => catalogSatellite({
    id, name, english, category: `${parent === "uranus" ? "天王星" : parent === "neptune" ? "海王星" : "冥王星"} / 天然卫星`, parent, color: "#aaa39a", texture: id, radius, orbit,
    description: `${name}是${parent === "uranus" ? "天王星" : parent === "neptune" ? "海王星" : "冥王星"}系统中的小型卫星，表面资料有限。`, facts: [["physical:radius"], ["physical:orbit", "天"], ["所属天体", parent === "uranus" ? "天王星" : parent === "neptune" ? "海王星" : "冥王星", ""], ["资料状态", "有限", ""]], feature: "撞击地貌与冰质表面", featureText: "该卫星缺少完整全球测绘，当前以低对比度程序化表面表达其已知外观。", caption: `${name}轨道`, detail: "观测资料有限 / 程序化补全", source: `${parent}/moons/${id}/`
  })),
  ...[
    ['hiiaka', '妊卫一', "HIʻIAKA", 'haumea', .105, 3.55, 'hiiaka', '妊神星较大的外侧卫星，遥感光谱显示丰富的水冰，旋转明显快于绕行。'],
    ['namaka', '妊卫二', 'NAMAKA', 'haumea', .07, 2.4, 'namaka', '妊神星较小的内侧卫星。画面以倾斜轨道展示它与妊卫一不同的运行平面。'],
    ['dysnomia', '阋卫一', 'DYSNOMIA', 'eris', .15, 2.4, 'dysnomia', '阋神星的卫星，约每 15.8 天完成一次绕行；主星采用相同自转周期；初始经线和极轴为示意。'],
  ].map(([id, name, english, parent, radius, orbit, texture, description]) => catalogSatellite({
    id, name, english, parent, radius, orbit,
    category: `${parent === 'haumea' ? '妊神星' : '阋神星'} / 天然卫星`, color: '#c9c7c3', texture,
    baseTexture: `artistic/${texture}-1920.webp`, high: `artistic/${texture}-3840.webp`,
    description, facts: [["physical:radius"], ["physical:orbit", "天"], ['所属天体', parent === 'haumea' ? '妊神星' : '阋神星', ''], ['地表资料', '未测绘', '']],
    feature: '卫星绕行与冰质地表示意', featureText: '尚无完整地表测绘，画面沿用冰质艺术地表来展示体积与光照。轨道与外形为示意。',
    caption: `${name}地表示意`, detail: '共享艺术地表 / 非实测地图', source: `dwarf-planets/${parent}/`,
  })),
].map((body) => {
  const model = bodyModels[body.id] || {};
  const tier = model.radialShape?.tier;
  const isArtistic = artisticTextures.has(body.id);
  const baseDetail = isArtistic ? "AI 艺术重绘 / 完整地表" : body.detail;
  const detail = tier === "official-spacecraft"
    ? (isArtistic ? "NASA 官方实测三维形状 / AI 艺术地表" : `${baseDetail} · NASA 实测三维地形`)
    : tier === "image-inferred"
    ? "探测实拍轮廓三维重建（示意） / AI 艺术地表"
    : tier === "constrained-statistical"
    ? "轴比与光变约束形态示意（非实测地形） / AI 艺术地表"
    : baseDetail;
  const shapeNoteMap = {
    kerberos: "三维外形依据新视野号实拍（PIA20034）与论文三轴约束重建为双叶接触双星，未观测背面为光滑推断。",
    hydra: "三维外形依据新视野号 LORRI 实拍轮廓与论文三轴尺寸重建为多叶扁平不规则体，未观测背面为光滑推断。",
    nix: "三维外形依据新视野号 LORRI/MVIC 实拍轮廓与撞击盆地观测重建，未观测背面为光滑推断。",
    metis: "三维外形依据伽利略号双视角实拍剪影与实测三轴尺寸重建，未观测半球为光滑推断。",
    himalia: "三维外形结合卡西尼号实拍与 2018 年恒星掩星长短轴比并叠加低频统计棱面，属形态示意而非实测地形。",
    nereid: "三维外形在开普勒 K2 光变与红外约束（a:c ≤ 1.3）内叠加低频钝角棱面，属形态示意而非实测地形。",
    styx: "三维外形按新视野号实测三轴比例叠加克制的低频棱面起伏，属形态示意而非实测地形。",
    adrastea: "三维外形按 PCK00011 实测三轴比例叠加克制的低频棱面起伏，属形态示意而非实测地形。",
  };
  let featureText = isArtistic && body.featureText.includes("低对比度程序化表面")
    ? "该卫星缺少完整全球测绘，图中地貌为艺术构建，呈现冰质平原、裂隙与撞击结构。"
    : body.featureText;
  if (shapeNoteMap[body.id]) featureText = `${featureText} ${shapeNoteMap[body.id]}`;
  return {
    ...body,
    ...bodyModels[body.id],
    facts: resolvePhysicalFacts(body),
    group: body.parent ? "moons" : "others",
    ...(isArtistic ? {
      baseTexture: `artistic/${body.id}-1920.webp`,
      high: `artistic/${body.id}-3840.webp`,
      caption: `${body.name}地表`,
    } : {}),
    detail,
    featureText,
  };
}).map(body => ({...body, featureText: `${body.featureText}${body.spinNote ? ` ${body.spinNote}。` : physicalDefinitions.bodies[body.id]?.rotation?.provider === 'illustrative-tumbling' ? ' 自转采用观测周期附近的非规则翻滚示意，不用于姿态预测。' : ''}`}));
