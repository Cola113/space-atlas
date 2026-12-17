// Metadata only. Viewer modules are imported on demand by observatory.js.
export const observations = [
  ["rings", "星星穿过土星环", "土星环", "./missions/saturn-rings.js", "openSaturnRings", "扫过环缝，哪儿最透光？"],
  ["echo", "给月球和火星发信号", "月球与火星", "./mars-echo/index.js", "openMarsEcho", "同时发出，两地回信差多久？"],
  ["samples", "找火星上的样本管", "毅力号样本管", "./mars-samples/index.js", "openMarsSamples", "空气管和岩芯管，里面差在哪？"],
  ["venus", "看金星变成月牙", "一圆一弯的金星", "./sky-lab/venus-phases.js", "openVenusPhases", "为什么越弯，看起来越大？"],
  ["jupiter", "找木星上的影子", "木星上的影子", "./experiences/jupiter.js", "openJupiterShadows", "哪一道黑影属于木卫一？"],
  ["cassini", "飞过土卫二的冰泉", "土卫二冰泉", "./missions/cassini.js", "openCassini", "穿过冰雾时，飞船离地多高？"],
  ["phobos", "在火卫一看日食", "火卫一上露出一半的太阳", "./experiences/phobos.js", "openPhobosEclipse", "同一秒，两座站都能见光吗？"],
  ["mars-loop", "看火星掉头", "火星在星空里的回环", "./sky-lab/mars-loop.js", "openMarsLoop", "地球超车时，火星真倒退了？"],
  ["earth-eclipse", "追着月影看日全食", "长焦镜头下的日全食", "./eclipse-2027/index.js", "openEclipse2027", "换个地点，太阳何时重现？"],
  ["analemma", "看太阳画出 8 字", "地球与火星的太阳轨迹", "./sky-lab/analemma.js", "openAnalemma", "在火星拍一年，轨迹也一样吗？"],
  ["lunar-libration", "月球为什么会摇头点头", "月球光学天平动", "./sky-lab/lunar-libration.js", "openLunarLibration", "潮汐锁定下，为何能看见 59% 月面？"],
  ["gravity-assist", "旅行者 2 号怎样借力飞出", "引力弹弓大巡游", "./sky-lab/gravity-assist.js", "openGravityAssist", "不靠木星借力，能飞到海王星吗？"],
  ["laplace-resonance", "木卫一二三的 1:2:4 节拍", "拉普拉斯轨道共振", "./sky-lab/laplace-resonance.js", "openLaplaceResonance", "为何三颗伽利略卫星永远不会同侧连珠？"],
  ["earth-seasons", "为什么夏天热不是离太阳近", "23.4° 黄赤交角与四季", "./sky-lab/earth-seasons.js", "openEarthSeasons", "1 月地球离太阳最近，北半球为何最冷？"],
  ["horseshoe-orbit", "土卫十与十一的换轨之舞", "马蹄形共轨交换", "./sky-lab/horseshoe-orbit.js", "openHorseshoeOrbit", "两颗共享同一轨道的卫星，为何擦肩而不相撞？"],
  ["mercury-resonance", "水星上的两次日出", "3:2 自转共振", "./sky-lab/mercury-resonance.js", "openMercuryResonance", "为何在水星赤道，太阳升起后还会倒退落下再升起？"],
  ["lagrange-jwst", "引力平衡处的太空望远镜", "拉格朗日点与 JWST", "./sky-lab/lagrange-jwst.js", "openLagrangeJwst", "JWST 为什么能一直背对太阳停在日地 L2？"],
  ["kepler-area", "靠近太阳为什么跑得更快", "开普勒第二定律", "./sky-lab/kepler-area.js", "openKeplerArea", "哈雷彗星为何在近日点飞驰，远日点却漫步数十年？"],
];

// The shot ID is also the legacy share ID. Only unassigned shots belong to the lab.
export const momentViews = new Map([
  ['saturn-starlight', ['rings', '扫过环缝']],
  ['mars-three-forks', ['samples', '找样本管']],
  ['venus-crescent', ['venus', '看盈亏']],
  ['jupiter-double-transit', ['jupiter', '三影同现']],
  ['enceladus-south-plume', ['cassini', '卡西尼飞越']],
  ['phobos-mars-sky', ['phobos', '双站日食']],
  ['total-eclipse-2027', ['earth-eclipse', '追踪全食带']],
  ['mercury-double-sunrise', ['mercury-resonance', '日出原理']],
]);
export const shotMoments = new Map(Array.from(momentViews, ([moment, [shot]]) => [shot, moment]));
export const experiments = observations.filter(([id]) => !shotMoments.has(id));
