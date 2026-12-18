import { experiments, momentViews, observations } from './experiment-catalog.js';

export const PALETTE_GROUPS = Object.freeze([
  { id: 'all', label: '全部' },
  { id: 'body', label: '天体' },
  { id: 'surface', label: '着陆' },
  { id: 'moment', label: '奇观' },
  { id: 'lab', label: '实验室' },
  { id: 'portal', label: '深空与工具' },
]);

const searchDescriptions = new Map([
  ['rings', '星星穿过土星环', '扫过环缝，观测恒星掩星光变', 'saturn rings occultation 掩星 环缝'],
  ['echo', '给月球和火星发信号', '同时发出脉冲，实时比较地月与地火回波', 'moon mars radio light time 光行时 信号'],
  ['samples', '找火星上的样本管', '在毅力号 Mastcam-Z 影像中识别样本管', 'perseverance mars 毅力号 样本管'],
  ['venus', '看金星变成月牙', '对比内行星相位变化与视直径变化', 'venus phases 金星 相位 盈亏'],
  ['jupiter', '找木星上的影子', '识别伽利略卫星本影与光行时位置', 'jupiter shadows io europa 木星 影凌'],
  ['cassini', '飞过土卫二的冰泉', '驾驶卡西尼号穿越土卫二南极冰粒羽流', 'cassini enceladus plume 卡西尼 土卫二 羽流'],
  ['phobos', '在火卫一看日食', '双站同秒对比火星遮蔽太阳的瞬间', 'phobos eclipse 火卫一 日食'],
  ['mars-loop', '看火星掉头', '观察地球超车引起的火星视觉逆行回环', 'mars retrograde loop 火星 逆行'],
  ['earth-eclipse', '追着月影看日全食', '追踪 2027 年日全食月影与各地天空', '2027 eclipse 日全食 日食 月影'],
  ['analemma', '看太阳画出 8 字', '对比地球与火星一年中同一时刻的太阳 8 字轨', 'analemma 8字 日行迹 太阳'],
  ['lunar-libration', '月球为什么会「摇头点头」？', '实时演示椭圆轨道与倾角引起的月球天平动与 59% 可见月面', 'moon libration 月球 天平动 摇头 近地点 远地点'],
  ['gravity-assist', '旅行者 2 号怎样借力飞出太阳系？', '复原 1977–1989 四大行星引力弹弓大巡游与逃逸速度跃升', 'voyager gravity assist 旅行者 引力弹弓 借力 大巡游'],
  ['laplace-resonance', '木卫一二三的 1:2:4 拉普拉斯共振', 'IMCCE L1.2 实历检验相位角 Φ = 180° 与潮汐加热机制', 'laplace resonance io europa ganymede 拉普拉斯 共振 木卫 节拍 潮汐'],
  ['earth-seasons', '为什么夏天热不是因为离太阳近？', '23.4° 黄赤交角、正午入射角与 1 月近日点/7 月远日点实历对比', 'seasons tilt obliquity insolation 四季 黄赤交角 近日点 远日点 夏至 冬至'],
  ['horseshoe-orbit', '土卫十与十一的马蹄形共轨交换', '相距仅 50 km 的共轨卫星每 4 年引力互换内外轨道而不相撞', 'janus epimetheus horseshoe coorbital 土卫十 土卫十一 马蹄 共轨 换轨'],
  ['mercury-resonance', '水星 3:2 自转共振与二次日出', '近日点公转角速度反超自转导致太阳在赤道东地平线倒退再升', 'mercury resonance double sunrise 水星 共振 二次日出 近日点'],
  ['lagrange-jwst', '日地拉格朗日点与 JWST L2 晕轨道', '限制性三体洛希势能、L1–L5 稳定性与韦布望远镜避影晕轨', 'lagrange jwst l2 halo roche 拉格朗日点 韦布 晕轨道'],
  ['kepler-area', '开普勒第二定律：等面积扫掠', '地球、火星与哈雷彗星等时间窗近日/远日扇形面积严格守恒', 'kepler second law equal area halley 开普勒 第二定律 面积 哈雷'],
].map(([id, ...meta]) => [id, meta]));

// The experiment catalogue decides membership. Keep longer search titles and aliases where available.
export const OBSERVATORY_LAB_ENTRIES = Object.freeze(experiments.map(([id, name, subject, , , prompt]) => {
  const [title, description, keywords] = searchDescriptions.get(id) ?? [name, prompt, ''];
  return [id, title, description, [name, subject, keywords].join(' ')];
}));

const normalize = (value) => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();

export function buildPaletteIndex({ bodies = [], landingSites = {}, moments = [], scenes = [], includeSolar = false } = {}) {
  const items = [];

  // Featured tools & deep-sky scenes
  items.push(
    { id: 'tool:almanac', group: 'portal', kind: 'almanac', title: '实时星历天象预报（日食·月食·冲日·大距）', subtitle: '太阳系星历 · 从当前日期即时推算未来真实天象并一键直达', keywords: 'almanac eclipse opposition elongation full moon 日食 月食 冲日 大距 满月 预报 天象' },
    { id: 'tool:scale', group: 'portal', kind: 'scale', title: '1:1 真实物理尺度与测距对比', subtitle: '太阳系工具 · 任意双星真实直径、扁率、环跨度与实时光行时', keywords: 'scale size compare distance light time 尺度 大小 对比 距离 光行时' },
    { id: 'tool:constellations', group: 'portal', kind: 'constellations', title: '切换全天 88 座 IAU 星座、网格与梅西耶目录', subtitle: '天球工具 · 全天 88 星座、天球网格、30 处梅西耶深空与传送门', keywords: 'constellation star sky messier grid m42 m51 m16 sgra 星座 星空 梅西耶 网格 深空 猎户座 创生之柱' },
    { id: 'tool:galaxy', group: 'portal', kind: 'galaxy', title: '银河系三维漫游', subtitle: 'G · 恒星搜索、自由飞行与三维测距', keywords: 'galaxy milky way 银河系 星系 漫游 本地泡 近邻恒星 银心 猎户支臂' },
    { id: 'tool:spacecraft', group: 'portal', kind: 'spacecraft', title: '切换深空探测器实时轨迹层', subtitle: '太阳系任务 · 旅行者 1/2 号、新视野号、帕克、JWST、朱诺与欧罗巴快船', keywords: 'spacecraft voyager new horizons parker jwst juno europa clipper 探测器 航天器 旅行者 新视野 帕克 韦布' },
    { id: 'tool:postcard', group: 'portal', kind: 'postcard', title: '导出天文观测明信片（PNG 截图）', subtitle: '观测工具 · 带日期 UTC、坐标、视直径与科学数据声明角标', keywords: 'postcard screenshot export photo capture 截图 明信片 导出 拍照' },
    { id: 'tool:shortcuts', group: 'portal', kind: 'shortcuts', title: '打开全站键盘快捷键速查（?）', subtitle: '交互帮助 · 轨道、星空、实验室与深空观测快捷键一览', keywords: 'shortcuts keyboard help 快捷键 键盘 帮助' },
    { id: 'tool:live-1x', group: 'portal', kind: 'live', title: '切换此刻实时同步（1×）', subtitle: '时间工具 · 按当前 UTC 真实时钟推进太阳系与日照', keywords: 'live now realtime today 实时 此刻 今天 1x' },
    { id: 'tool:tiangong', group: 'portal', kind: 'tiangong', title: '天宫空间站轨道过境', subtitle: '地球近地轨道 · 3D 空间站、舷窗日出与双实验舱', keywords: 'tiangong css station space 天宫 空间站 中国 舷窗' },
    { id: 'tool:sl9', group: 'portal', kind: 'sl9', title: '1994 苏梅克-列维 9 号撞击木星档案', subtitle: '历史撞击演示 · 哈勃观测时刻与云顶羽流', keywords: 'sl9 shoemaker levy jupiter 1994 彗星 撞击 木星' },
    { id: 'tool:keeler', group: 'portal', kind: 'keeler', title: '土卫三十五 · 基勒缝贴环飞行', subtitle: '土星 A 环 · 环边冰浪与春分长影近景', keywords: 'daphnis keeler saturn ring 土卫35 基勒缝 贴环' },
    { id: 'tool:photos', group: 'portal', kind: 'photos', title: '真实观测影像图鉴', subtitle: 'NASA / ESA / JPL 任务原图与灯箱', keywords: 'photos gallery hubble cassini juno 影像 照片 实拍 图鉴' },
  );

  for (const scene of scenes) {
    if (!includeSolar && scene.id === 'solar-system') continue;
    items.push({
      id: `scene:${scene.id}`,
      group: 'portal',
      kind: 'href',
      href: scene.path,
      title: `前往「${scene.name}」观测站`,
      subtitle: `${scene.english} · 切换场景目的地`,
      keywords: `${scene.name} ${scene.english} ${scene.id} 场景 目的地 ${scene.id === 'pillars-of-creation' ? '创世之柱 M16 鹰状星云' : ''}`,
    });
  }
  items.push(
    { id: 'portal:trappist', group: 'portal', kind: 'href', href: '/pillars-of-creation/?mode=trappist1', title: 'TRAPPIST-1 七行星系统', subtitle: '共振轨道、行星近景、尺寸对比与 1e 地表天空', keywords: 'trappist trappist1 系外行星' },
    { id: 'portal:trappist-transit', group: 'portal', kind: 'href', href: '/pillars-of-creation/?mode=trappist1&tpview=transit', title: 'TRAPPIST-1 凌星观测实验', subtitle: '恒星圆面、轨道与光变曲线联动，改变经过路径', keywords: 'trappist transit exoplanet light curve 凌星 光变 测光 系外行星' },
    { id: 'portal:sgra', group: 'portal', kind: 'href', href: '/black-hole/?v=1&spin=0.9&mass=sgr', title: '人马座 A*（银河中心黑洞）', subtitle: '430 万倍太阳质量标尺 · Kerr 自旋黑洞', keywords: 'sgr a* galactic center black hole 人马座 银心 黑洞' },
    { id: 'portal:m87', group: 'portal', kind: 'href', href: '/black-hole/?v=1&spin=0.94&mass=m87', title: 'M87*（室女座超大质量黑洞）', subtitle: '65 亿倍太阳质量标尺 · EHT 首次成像目标', keywords: 'm87 virgo black hole eht 室女座 黑洞' },
    { id: 'portal:m51-3d', group: 'portal', kind: 'href', href: '/whirlpool-galaxy/?explore=1', title: '涡状星系 M51 · 三维空间探索', subtitle: '由哈勃实拍引导的 3D 旋臂体积与差速演示', keywords: 'm51 whirlpool 3d flight galaxy 涡状星系 三维 探索' },
  );

  for (const [labId, title, subtitle, kw] of OBSERVATORY_LAB_ENTRIES) {
    items.push({
      id: `lab:${labId}`,
      group: 'lab',
      kind: 'lab',
      labId,
      title,
      subtitle: `观测实验室 · ${subtitle}`,
      keywords: `${labId} ${kw} 实验室 实验`,
    });
  }

  for (const body of bodies) {
    items.push({
      id: `body:${body.id}`,
      group: 'body',
      kind: 'body',
      bodyId: body.id,
      title: body.name,
      subtitle: `${body.english || ''} · ${body.category || ''}`.replace(/^\s*·\s*|\s*·\s*$/g, ''),
      keywords: `${body.id} ${body.name} ${body.english || ''} ${body.designation || ''} ${body.aliases || ''} ${body.category || ''}`,
    });
  }

  for (const site of Object.values(landingSites)) {
    if (site.siteId === 'moon-tycho') continue; // keep 2077 easter egg hidden until unlocked
    items.push({
      id: `site:${site.siteId}`,
      group: 'surface',
      kind: 'surface',
      bodyId: site.id,
      siteId: site.siteId,
      title: `${site.name} · ${site.title}`,
      subtitle: `地表着陆观景 · ${site.provenance || ''}`,
      keywords: `${site.siteId} ${site.id} ${site.name} ${site.english || ''} ${site.title} 着陆 地表 降落`,
    });
  }

  for (const moment of moments) {
    const shot = momentViews.get(moment.id)?.[0];
    const aliases = shot ? [shot, observations.find(([id]) => id === shot)?.[1], ...(searchDescriptions.get(shot) || [])].join(' ') : '';
    items.push({
      id: `moment:${moment.id}`,
      group: 'moment',
      kind: 'moment',
      momentId: moment.id,
      title: moment.title,
      subtitle: `${moment.meta || ''} · ${moment.brief || ''}`,
      keywords: `${aliases} ${moment.id} ${moment.title} ${moment.meta || ''} ${moment.brief || ''} ${moment.bodyId || ''} 奇观 时刻`,
    });
  }

  return items.map(item => ({
    ...item,
    _title: normalize(item.title),
    _hay: normalize(`${item.title} ${item.subtitle} ${item.keywords}`),
  }));
}

export function searchPalette(index, query = '', group = 'all', limit = 36) {
  const q = normalize(query);
  const terms = q ? q.split(' ').filter(Boolean) : [];
  const filtered = [];
  for (const item of index) {
    if (group !== 'all' && item.group !== group) continue;
    if (!terms.length) {
      filtered.push({ item, score: item.group === 'portal' ? 1 : item.group === 'lab' ? 2 : 3 });
      continue;
    }
    if (!terms.every(term => item._hay.includes(term))) continue;
    let score = 50;
    if (item._title === q) score = 0;
    else if (item._title.startsWith(q)) score = 5;
    else if (item._title.includes(q)) score = 15;
    else if (terms.every(term => item._title.includes(term))) score = 25;
    filtered.push({ item, score });
  }
  filtered.sort((a, b) => a.score - b.score || a.item.title.localeCompare(b.item.title, 'zh-CN'));
  return filtered.slice(0, limit).map(entry => entry.item);
}
