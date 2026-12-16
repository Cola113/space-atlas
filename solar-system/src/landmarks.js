import * as THREE from "three";
import { createElement, MapPin } from 'lucide';
import { uvDirection, ringShadowAnchor, geographicUv as geographic } from './feature-anchors.js';
import { shapeSurfacePoint, shapeSurfaceNormal } from './body-geometry.js';
import { OCCATOR, EUROPA_PLUME } from './volatile-activity.js';
import { createLandmarkPreview } from './landmark-preview.js';

export const landmarks = {
  mercury: [
    {
      id: "caloris",
      name: "卡洛里斯盆地",
      uv: geographic(30.5, 189.8),
      location: "30.5°N / 189.8°E · 直径约 1,550 km 巨型撞击盆地",
      text: "水星最壮观的年轻多环撞击盆地，坑底被明亮平滑的火山熔岩平原填充，中心辐射出蜘蛛状潘提翁槽沟。",
      source: "https://planetarynames.wr.usgs.gov/Feature/975",
    },
    {
      id: "discovery-rupes",
      name: "发现号断崖",
      uv: geographic(-56.3, 321.7),
      location: "56.3°S / 321.7°E · 长约 650 km 逆冲断层",
      text: "水星铁核在数十亿年间冷却收缩挤压地壳形成的巨大逆冲叶状悬崖，落差最高可达约 2 千米。",
      source: "https://planetarynames.wr.usgs.gov/Feature/1540",
    },
    {
      id: "hollows",
      name: "亮缘凹地",
      uv: geographic(-14.6, 204.2),
      location: "拉德特拉迪等坑内 / 信使号发现的亮蓝凹地群",
      text: "信使号在水星撞击坑壁与中央峰发现的浅平亮边凹地，被认为由富挥发分矿物在强烈日照下升华退缩形成。标记指向代表性分布区。",
      source: "https://science.nasa.gov/mercury/",
    },
  ],
  venus: [
    {
      id: "ishtar-terra",
      name: "伊什塔尔高地",
      uv: geographic(70.4, 27.5),
      location: "70.4°N / 27.5°E · 北半球高原大陆（厚云层下雷达实测）",
      text: "面积接近澳大利亚的北纬高地，麦哲伦号雷达穿透浓厚硫酸云测绘出拉克希米高原及边缘造山带；光学视图中位于厚云之下。",
      source: "https://planetarynames.wr.usgs.gov/Feature/2723",
    },
    {
      id: "maxwell-montes",
      name: "麦克斯韦山",
      uv: geographic(65.2, 3.3),
      location: "65.2°N / 3.3°E · 高约 11 km 金星最高峰（雷达实测）",
      text: "矗立在伊什塔尔高地东缘的金星最高山脉，比金星平均半径高出约 11 千米，山顶因高温高压下的金属化合物霜层呈现极高雷达反射率。",
      source: "https://planetarynames.wr.usgs.gov/Feature/3755",
    },
    {
      id: "maat-mons",
      name: "玛阿特火山",
      uv: geographic(0.5, 194.6),
      location: "0.5°N / 194.6°E · 高约 8 km 盾状火山（雷达实测）",
      text: "阿特拉区巨大的盾状火山，麦哲伦号 1991 年多次雷达重访影像对比揭示其北侧火山口在 8 个月内出现形变，为金星近期火山活动提供直接证据。",
      source: "https://planetarynames.wr.usgs.gov/Feature/3549",
    },
  ],
  sun: [
    { id: 'sunspot-group', name: '太阳黑子群', dynamic: 'sunspot-group', zoom: 1.05, location: '中低纬活动带 / 差动自转示意', text: '黑子群在南北纬活动带内浮现并按纬度差动自转（赤道约 24.5 天，高纬更慢）。自转率采用 Snodgrass & Ulrich (1990) 经验公式，黑子位置与 11 年活动周为程序示意，非实时太阳观测或 MHD 模拟。', source: 'https://ui.adsabs.harvard.edu/abs/1990ApJ...351..309S/abstract' },
    { id: 'prominence', name: '日珥', dynamic: 'prominence', zoom: 1.5, location: '太阳边缘 / 磁场活动示意', text: '等离子体沿磁场形成拱环。标记对应当前模拟日珥，不代表实时太阳活动。', source: 'https://science.nasa.gov/blogs/the-sun-spot/2019/07/03/fridays-solar-prominence/' },
    { id: 'solar-eruption', name: '物质喷发', dynamic: 'solar-eruption', zoom: 2, location: '活动区域 / 喷发示意', text: '标记随当前模拟喷发出现和消失，位置与演示时间不代表实时观测。', source: 'https://science.nasa.gov/blogs/the-sun-spot/2019/07/03/fridays-solar-prominence/' },
  ],
  earth: [
    {
      id: "beijing",
      name: "北京与华北平原",
      uv: geographic(39.9, 116.4),
      location: "39.9°N / 116.4°E",
      text: "山地与平原在这里交汇。夜侧的灯光勾勒出城市与交通走廊。",
      source:
        "https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/",
    },
    {
      id: "himalaya",
      name: "喜马拉雅山脉",
      uv: geographic(28, 86.9),
      location: "28.0°N / 86.9°E",
      text: "弧形山脉沿青藏高原南缘延伸，积雪与周围高原形成鲜明对比。",
      source: "https://science.nasa.gov/earth/",
    },
    {
      id: "nile",
      name: "尼罗河流域",
      uv: geographic(27, 31),
      location: "27.0°N / 31.0°E",
      text: "绿色河谷穿过沙漠。夜间灯光沿河流聚集，向北汇入三角洲。",
      source:
        "https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/",
    },
    {
      id: "earth-aurora",
      name: "极光卵",
      dynamic: "earth-aurora",
      trackDirection: true,
      zoom: 1.0,
      location: "IGRF 地磁南北极约 65°–75° / 磁午夜偏置光幕示意",
      text: "地球极光环绕地磁两极（北磁极约 80.9°N、72.8°W）而非地理极点，并在太阳风挤压下偏向磁午夜一侧；底层 557.7 nm 氧绿光与高空 630.0 nm 氧红光在暗面与晨昏线附近清晰显现。真实极光强弱取决于太阳风与 Kp 地磁指数（星历无法预报），此处亚暴强度与幕高为科普示意。",
      source: "https://science.nasa.gov/sun/auroras/",
    },
  ],
  moon: [
    {
      id: "tycho",
      name: "第谷撞击坑",
      uv: geographic(-43.31, 348.64),
      location: "43.31°S / 11.36°W · 南半球高地",
      text: "月球南半球最醒目的年轻撞击坑，直径约 85 千米，明亮的辐射纹横跨大半个近月面，中央峰高耸于坑底。",
      source: "https://planetarynames.wr.usgs.gov/Feature/6175",
      easterEgg: "songbird-2077",
    },
    {
      id: "mare-tranquillitatis",
      name: "静海",
      uv: geographic(8.5, 31.4),
      location: "8.50°N / 31.40°E · 暗色玄武岩月海",
      text: "宽阔平坦的玄武岩月海盆地，色泽偏蓝灰；阿波罗 11 号曾在其西南边缘降落，留下人类在地球之外的第一枚脚印。",
      source: "https://planetarynames.wr.usgs.gov/Feature/3690",
      easterEgg: "songbird-2077",
    },
    {
      id: "crystal-palace-l1",
      name: "水晶宫 · 地月 L1",
      dynamic: "crystal-palace-l1",
      trackDirection: true,
      focusPoint: true,
      zoom: 1.0,
      location: "地月 L1 拉格朗日点 · 距月球约 5.8 万公里（2077 彩蛋）",
      text: "位于地球与月球引力平衡处的双环轨道空间站，随地月连线同步运行。",
      source: "https://science.nasa.gov/resource/what-is-a-lagrange-point/",
      easterEgg: "songbird-2077",
    },
  ],
  mars: [
    { id: 'north-pole', name: '北极冰冠', uv: geographic(90, 0), location: '90°N / 北极高原（Planum Boreum）', text: '永久水冰帽保留着逆时针螺旋风蚀峡谷与北极大峡谷（Chasma Boreale），外围季节性二氧化碳干冰霜盖按火星太阳黄经 L_s 随季节在约 80°N–55°N 间伸缩。季节纬度边界有观测依据，螺旋槽与碎裂霜缘为程序示意。', source: 'https://www.usgs.gov/maps/geologic-map-north-polar-region-mars' },
    { id: 'south-pole', name: '南极冰冠', uv: geographic(-87, 315), location: '约 87°S / 45°W · 南极高原（Planum Australe）', text: '南极永久残余冰冠远小于北极且明显偏离地理南极，由水冰与表层干冰及螺旋裂谷组成；南半球冬季周围会扩展出大范围季节性干冰霜盖，夏季几乎完全升华。季节纬度边界按 L_s 计算，局部峡谷与霜缘形态为程序示意。', source: 'https://www.usgs.gov/maps/geologic-map-south-polar-region-mars' },
    {
      id: "olympus",
      name: "奥林帕斯山",
      uv: geographic(18.65, 226.2),
      location: "18.65°N / 226.20°E",
      text: "宽广的盾状火山，山顶可辨认出相互重叠的火山口。",
      source: "https://planetarynames.wr.usgs.gov/Feature/4453",
    },
    {
      id: "marineris",
      name: "水手号峡谷",
      uv: geographic(-13.74, 300.8),
      location: "13.74°S / 300.80°E",
      text: "横贯赤道以南的巨大峡谷群，分支与断裂向两侧延伸。",
      source: "https://planetarynames.wr.usgs.gov/Feature/6288",
    },
    {
      id: "mars-dust-storm",
      name: "区域沙尘暴",
      dynamic: "mars-dust-storm",
      location: "中低纬沙尘廊道 / 演变为示意",
      text: "火星稀薄大气中的区域沙尘暴常在赫拉斯盆地边缘、水手号峡谷至克律塞平原或索利斯高原扬起，并随风扩张拖出斜向尘羽锋面。这里自动间歇演示，也可点击「模拟沙尘暴」触发；风暴时刻、位置与扩散速率为程序示意，不代表实时天气。",
      source: "https://science.nasa.gov/mars/weather/",
    },
  ],
  jupiter: [
    {
      id: "red-spot",
      name: "大红斑",
      uv: [0.366, 0.383],
      location: "南半球 / 云顶风暴（示意位置）",
      text: "长期存在的巨大反气旋风暴，西侧拖出翻涌的南赤道带湍流尾迹。这里定位的是当前贴图中的大红斑，位置不代表实时经度。",
      source: "https://science.nasa.gov/jupiter/jupiter-facts/",
    },
    {
      id: "north-polar-cyclones",
      name: "北极八边形气旋群",
      zoom: .55,
      labelClearance: .185,
      uv: geographic(90, 0),
      location: "北极 / 约 83°N 八边形气旋阵列（朱诺号 PIA24237）",
      text: "八个气旋环绕中央风暴。俯视北极，各自的云丝逆时针卷动，整组的位置变化慢得多。底图取自朱诺号四次飞掠的拼图，极点缺口和标注区经局部补绘。云流为加速示意。",
      source: "https://science.nasa.gov/photojournal/all-eight-northern-circumpolar-cyclones-in-2020/",
    },
    {
      id: "south-polar-cyclones",
      name: "南极五边形气旋群",
      zoom: .55,
      labelClearance: .195,
      uv: geographic(-90, 0),
      location: "南极 / 约 83°S 五边形气旋阵列（朱诺号 PJ1、PJ4）",
      text: "五个气旋围着一个稍偏离南极点的中心气旋。俯视南极，每个气旋内部的云丝都顺时针卷动。底图采用朱诺号第 1 和第 4 次近木点飞掠的对齐拼图，位置近似，云流为加速示意。",
      source: "https://www.missionjuno.swri.edu/junocam/processing?id=4245",
    },
  ],
  saturn: [
    { id: 'ring-shadow', name: '土星环阴影', dynamic: 'ring-shadow', location: '云顶 / 环系投影', text: '光环挡住阳光，在云层上形成暗带。标记依据当前日照与环面计算，阴影对比度经过展示增强。', source: 'https://science.nasa.gov/saturn/facts/' },
    { id: 'hexagon', name: '北极六边形风暴', uv: geographic(90, 0), location: '北极 / 约 78°N 六边形急流（卡西尼号 PIA21611）', text: '卡西尼号自然色实拍揭示土星北极被约 78°N 六边形急流与中心极地飓风眼包围，且随季节从 2013 年春季的蓝绿色演变为 2017 年夏至前的金黄色光化学霾（唯独风眼仍呈淡蓝色）。此处采用 NASA/JPL PIA21611 纯几何重投影实拍底图（零 AI 生成像素），随当前土星日下点纬度在春/夏实拍态间过渡，并叠加沿六边形流线的加速云流示意。', source: 'https://photojournal.jpl.nasa.gov/catalog/PIA21611' },
    { id: 'saturn-storm', name: '白色风暴', dynamic: 'saturn-storm', location: '北半球约 35°N / 经度与演变为示意', text: '参考卡西尼记录的 2010—2011 年巨大风暴：明亮对流云团膨胀，被急流拉成长尾。这里自动间歇演示，也可手动触发；演示频率不代表真实发生周期或当前天气。', source: 'https://science.nasa.gov/resource/spotting-saturns-northern-storm/' },
  ],
  uranus: [
    {
      id: "uranus-polar-hood",
      name: "季节性极冠霾",
      dynamic: "uranus-polar-hood",
      zoom: 1.18,
      location: "受照极区（随 97.8° 自转轴倾角季节切换）",
      text: "天王星以约 97.8° 侧躺公转，漫长的极昼促使向阳半球极区形成淡青白色光化学气溶胶极冠霾，极点附近伴随微弱深色极涡核心（哈勃与韦布观测）。极冠随当前日期真实日下点纬度切换南北与强弱，局部纹理为程序示意。",
      source: "https://science.nasa.gov/missions/webb/nasa-webb-scores-another-ringed-world-with-new-image-of-uranus/",
    },
    {
      id: "uranus-storm",
      name: "甲烷亮风暴斑",
      dynamic: "uranus-storm",
      location: "向阳中纬约 35°–42° / 经度与演变为示意",
      text: "参考凯克望远镜 2014 年与哈勃/韦布拍到的天王星高空亮甲烷对流云团：亮白风暴核在中纬顺行急流中向东拖出云尾并逐渐消散。真实风暴无固定可预报周期，位置、时刻与频率均为示意。",
      source: "https://esahubble.org/images/heic1906a/",
    },
  ],
  neptune: [
    { id: 'dark-spot', name: '大暗斑', uv: [0.563, 0.409], location: '南半球约 16°S / 贴图示意位置', text: '旅行者 2 号在 1989 年拍到的巨大大气涡旋，周围伴有快速变化的甲烷冰卷云。后续光谱观测支持深层气溶胶变暗的解释。这里保留贴图中的示意位置，演示暗斑的拉伸、边缘扰动与云丝流动；不代表当前天气或实测运动速度。', source: 'https://www.eso.org/public/news/eso2314/' },
    { id: 'neptune-vortex', name: '新生暗斑涡旋', dynamic: 'neptune-vortex', location: '南北半球交替生成 / 经度与演变为示意', text: '参考哈勃 2016 与 2018 年拍到的短期暗斑：伴生卷云先于暗核出现，暗核西移、偏向赤道并消散后卷云仍短暂残留。这里自动间歇演示，也可手动触发；位置、时刻与频率均为示意。', source: 'https://news.agu.org/press-release/hubble-captures-birth-of-giant-storm-on-neptune/' },
  ],
  io: [
    { id: 'io-loki', name: '洛基火山口', uv: geographic(13.0, 51.2), location: '13.0°N / 51.2°E · 直径约 200 km 熔岩湖', text: '太阳系热辐射最强的活火山洼地，周期性出现地壳倾覆更新并贡献木卫一总内热输出的重要份额。', source: 'https://planetarynames.wr.usgs.gov/Feature/3457' },
    { id: 'volcanic-plume', name: '火山喷发', dynamic: 'volcanic-plume', zoom: 1.3, location: '模拟热点 / 火山喷发', text: '喷发物从当前演示热点拱起并散落。此位置不指代某座已命名火山，强度与时间均为示意。', source: 'https://science.nasa.gov/jupiter/moons/io/' },
  ],
  phobos: [
    { id: 'stickney', name: '斯蒂克尼撞击坑', uv: geographic(1.0, 311.0), location: '1.0°N / 311.0°E · 直径约 9 km 巨坑', text: '占据火卫一近半宽度的巨型撞击坑，周围辐射出延伸数千米的并行沟槽与滚动砾石链。', source: 'https://planetarynames.wr.usgs.gov/Feature/5712' },
  ],
  vesta: [
    { id: 'rheasilvia', name: '雷亚西尔维娅盆地', uv: geographic(-71.9, 86.3), location: '71.9°S / 86.3°E · 直径约 505 km 南极盆地', text: '横跨灶神星南极的巨型撞击盆地，中央峰高达约 22 千米，与火星奥林帕斯山比肩，是灶神星族小行星与 HED 陨石的母源。', source: 'https://planetarynames.wr.usgs.gov/Feature/14965' },
  ],
  ceres: [
    { id: 'occator', name: '奥卡托亮斑', uv: geographic(OCCATOR.latitude, OCCATOR.longitude),
      location: '19.7°N / 239.6°E · 中央盐类亮斑', text: OCCATOR.text, source: OCCATOR.source },
  ],
  europa: [
    { id: 'europa-chaos', name: '康纳马拉混沌区', uv: geographic(9.7, 87.3), location: '9.7°N / 87.3°E · 冰壳破裂漂移带', text: '冰壳碎裂成数公里宽的浮冰块并在温暖次表层泥冰中旋转重组，指示下方存在全球液态海洋与热交换。', source: 'https://planetarynames.wr.usgs.gov/Feature/1287' },
    { id: 'europa-plumes', name: EUROPA_PLUME.title, dynamic: 'europa-plumes', zoom: 1.58, trackDirection: true,
      location: '南部高纬 / 喷口经度和可见光外观为示意', text: EUROPA_PLUME.text, source: EUROPA_PLUME.source },
  ],
  callisto: [
    { id: 'callisto-valhalla', name: '瓦尔哈拉多环盆地', uv: geographic(14.7, 304.0), location: '14.7°N / 304.0°E · 直径约 3,800 km 同心环', text: '太阳系已知最大的多环撞击构造，由古老冰岩地壳遭受剧烈撞击后产生数十道同心断层槽构成。', source: 'https://planetarynames.wr.usgs.gov/Feature/6287' },
    { id: 'callisto-craters', name: '吉普尔撞击坑链', uv: geographic(35.6, 311.3), location: '35.6°N / 311.3°E · 古老稠密撞击坑与坑链', text: '木卫四保存着太阳系最古老的高密度撞击坑地表，由分裂彗星连续撞击刻出的直线状坑链（Catena）清晰可见。', source: 'https://planetarynames.wr.usgs.gov/Feature/2172' },
  ],
  titan: [
    { id: 'titan-lakes', name: '克拉肯海与北极湖区', uv: geographic(68.0, 50.0), location: '68.0°N / 50.0°E · 液态甲烷/乙烷海（雷达实测）', text: '卡西尼号合成孔径雷达穿透浓厚橙色雾霾测绘出的北极液态碳氢化合物海洋，克拉肯海面积超越地球里海；太阳掠射时可见镜面反光。', source: 'https://planetarynames.wr.usgs.gov/Feature/14451' },
  ],
  enceladus: [
    { id: 'south-pole', name: '南极虎纹区', uv: geographic(-90, 0), location: '南极 / 虎纹裂缝区域', text: '南极裂缝向外输送水蒸气和冰粒，标记指向南极区域而非单条裂缝的测量坐标。', source: 'https://science.nasa.gov/mission/cassini/science/enceladus/' },
    { id: 'ice-plume', name: '南极冰粒喷流', dynamic: 'ice-plume', zoom: 1.4, location: '南极 / 喷流示意', text: '冰粒沿当前动画中的南极喷口向外扩散，亮度与规模为演示效果。', source: 'https://science.nasa.gov/mission/cassini/science/enceladus/' },
  ],
  triton: [
    { id: 'nitrogen-plume', name: '南极氮气喷流', dynamic: 'ice-plume', zoom: 1.4, location: '南纬约 55°–60° / 喷流示意', text: '旅行者 2 号 1989 年在海卫一南极区拍到约 8 km 高的氮气喷流，横向被风吹弯。喷口经度当时未确定，此处按同一机制重建，位置与强度为示意，不表示当前正在喷发。', source: 'https://science.nasa.gov/neptune/moons/triton/' },
  ],
  ganymede: [
    { id: 'ganymede-galileo', name: '伽利略暗区', uv: geographic(47.0, 230.4), location: '47.0°N / 230.4°E · 古老暗色高地', text: '木卫三最宽广的暗色古老冰岩地体，保留密集撞击坑与古老弧形槽沟（Furrows），与周围年轻明亮的构造槽带形成强烈对比。', source: 'https://planetarynames.wr.usgs.gov/Feature/2075' },
    { id: 'auroral-ovals', name: '极光卵', dynamic: 'auroral-ovals', zoom: 1.35, location: '南北中纬约 35°–50° / 羽状断续极光幕示意', text: '哈勃（STIS）与朱诺号（UVS）观测到木卫三南北中纬各悬有一圈由断续亮斑与光弧组成的极光卵，随木星 9.925 小时 System III 磁层周期来回摇摆，是其内禀磁场与地下咸水海洋的关键证据。实测辐射以远紫外（135.6 nm）与极暗可见氧线为主，此处三维羽状蓝紫光幕为科普展示增强，非同期观测重演。', source: 'https://esahubble.org/images/opo1509b/' },
  ],
  charon: [
    { id: 'charon-mordor', name: '莫多尔极区', uv: geographic(78.0, 0.0), location: '北极附近 / 红褐色托林沉积极冠', text: '新视野号发现冥卫一北极覆盖着绵延数百千米的深红褐色暗斑，被认为由冥王星逸散的甲烷分子在寒冷极夜凝结并经紫外辐照化为托林而成。', source: 'https://science.nasa.gov/dwarf-planets/pluto/moons/charon/' },
  ],
  pluto: [
    {
      id: "sputnik",
      name: "斯普特尼克平原",
      uv: [0.505, 0.6],
      location: "北半球 / 氮冰平原（示意位置）",
      text: "明亮的氮冰平原构成心形区域的一部分，与周围的深色高地形成鲜明对比。",
      source: "https://science.nasa.gov/resource/pluto-global-color-map/",
    },
  ],
  mimas: [
    { id: "herschel", name: "赫歇尔撞击坑", uv: [0.682, 0.492], location: "赤道附近 / 巨型撞击坑（贴图配准位）", text: "直径约 130 千米的赫歇尔撞击坑几乎占据土卫一半球，坑中央峰在低角度光照下尤其醒目。", source: "https://science.nasa.gov/saturn/moons/mimas/" },
  ],
  tethys: [
    { id: "odysseus", name: "奥德修斯撞击坑", uv: geographic(-32, 128), location: "西半球 / 多环盆地", text: "巨大的奥德修斯撞击坑横跨土卫三表面，低地形起伏让它看起来像一只浅色的眼睛。", source: "https://science.nasa.gov/saturn/moons/tethys/" },
  ],
  dione: [
    { id: "wispy", name: "亮纹地形", uv: geographic(-10, 235), location: "背土半球 / 构造条纹", text: "明亮的条纹沿断裂地形延展，可能由冰质物质沿裂缝暴露或喷出形成。", source: "https://science.nasa.gov/saturn/moons/dione/" },
  ],
  rhea: [
    { id: "rhea-craters", name: "稠密撞击坑区", uv: geographic(-18, 35), location: "南半球 / 古老高地", text: "土卫五的古老冰壳保存着密集撞击坑，坑壁上的亮色冰屑在晨昏线附近最容易辨认。", source: "https://science.nasa.gov/saturn/moons/rhea/" },
  ],
  iapetus: [
    { id: "cassini-regio", name: "卡西尼区域", uv: geographic(5, 240), location: "前进半球 / 深暗地形", text: "卡西尼区域的暗色覆盖与明亮冰质地形形成强烈边界，是土卫八最独特的全球特征。", source: "https://science.nasa.gov/saturn/moons/iapetus/" },
  ],
  miranda: [
    { id: "verona-rupes", name: "维罗纳断崖", uv: geographic(-18, 316), location: "南半球 / 巨型断崖", text: "维罗纳断崖是太阳系最高的已知悬崖之一，冰质断层在斜射光下呈现出清晰阴影。", source: "https://science.nasa.gov/uranus/moons/miranda/" },
  ],
  ariel: [
    { id: "ariel", name: "卡奇纳大峡谷", uv: geographic(-33.7, 246.0), location: "33.7°S / 246.0°E · 绵延约 620 km 冰裂谷", text: "天卫一拥有天王星五大卫星中最年轻明亮的水冰地表，卡奇纳等深邃构造峡谷与平滑谷底显示曾发生剧烈冰壳扩张与低温冰火山重塑。", source: "https://planetarynames.wr.usgs.gov/Feature/2878" },
  ],
  umbriel: [
    { id: "umbriel", name: "Wunda 亮环坑", uv: geographic(-7.9, 273.6), location: "7.9°S / 273.6°E · 暗冰地表中的亮冰环", text: "天卫二是天王星五大卫星中最暗的一颗，唯独赤道附近的 Wunda 撞击坑内悬有一圈耀眼的明亮水冰/二氧化碳霜环。", source: "https://planetarynames.wr.usgs.gov/Feature/6580" },
  ],
  titania: [
    { id: "titania", name: "墨西拿大峡谷", uv: geographic(-33.3, 335.0), location: "33.3°S / 335.0°E · 长约 1,492 km 断层裂谷", text: "天卫三是天王星最大的卫星，墨西拿峡谷绵延近 1,500 千米、深达数千米，见证了冰壳冻结膨胀导致的全球撕裂。", source: "https://planetarynames.wr.usgs.gov/Feature/3867" },
  ],
  oberon: [
    { id: "oberon", name: "哈姆雷特撞击坑", uv: geographic(-46.1, 44.4), location: "46.1°S / 44.4°E · 暗坑底古老大撞击坑", text: "天卫四最醒目的大撞击坑之一（直径约 206 km），坑底被深暗未知沉积物填平，周围交织明亮辐射纹。", source: "https://planetarynames.wr.usgs.gov/Feature/2341" },
  ],
};

export function landmarkFrame(feature, body, dynamicAnchor = () => null, shadows = true) {
  if (body.shapeReady === false) return null;
  body.mesh.updateWorldMatrix(true, false);
  let anchor;
  if (feature.dynamic === 'ring-shadow') {
    const sun = body.sunDirection.clone().transformDirection(body.mesh.matrixWorld.clone().invert());
    // The anchor is already the exact ellipsoid intersection, so it must not be
    // scaled onto the surface a second time.
    const point = shadows && ringShadowAnchor(sun, body.shape);
    if (point) anchor = { point: point.multiplyScalar(1.017), extent: 1 };
  } else if (feature.dynamic) anchor = dynamicAnchor(body.id, feature.dynamic);
  else {
    const local = shapeSurfacePoint(body, uvDirection(feature.uv));
    // Point the camera along the true surface normal, not the radius vector.
    anchor = {
      point: local.clone().multiplyScalar(1.017),
      viewDirection: shapeSurfaceNormal(body, local.clone()),
      extent: 1,
    };
  }
  if (!anchor) return null;
  return {
    point: anchor.point.clone().applyMatrix4(body.mesh.matrixWorld),
    direction: (anchor.viewDirection || anchor.point).clone().transformDirection(body.mesh.matrixWorld),
    extent: anchor.extent ?? (anchor.viewDirection ? Math.max(1, anchor.point.length()) : 1),
  };
}

export function landingFrame(site, body) {
  if (body.shapeReady === false) return null;
  body.mesh.updateWorldMatrix(true, false);
  const direction = uvDirection(geographic(site.latitude, site.longitude));
  const local = body.plateMesh && site.observerRadiusKm
    ? direction.clone().multiplyScalar(site.observerRadiusKm / body.plateMesh.displayRadiusKm)
    : shapeSurfacePoint(body, direction);
  return {
    point: local.clone().applyMatrix4(body.mesh.matrixWorld),
    direction: local.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(body.mesh.matrixWorld)).normalize(),
    extent: 1,
  };
}

export function landingPointVisible(frame, body, observer, bodies) {
  const towardCamera = observer.clone().sub(frame.point);
  if (frame.direction.dot(towardCamera) <= 1e-8 * towardCamera.length()) return false;
  const selfOccludes = Boolean(body.plateMesh || body.radialShape);
  const sightline = new THREE.Raycaster(observer, towardCamera.negate().normalize(), 0,
    observer.distanceTo(frame.point) - (selfOccludes ? .018 * body.radius : 0));
  const occluders = [];
  for (const other of bodies) {
    if ((other.id === body.id && !selfOccludes) || other.physicalAvailable === false || !other.root.visible) continue;
    other.mesh.updateWorldMatrix(true, false);
    occluders.push(other.mesh);
  }
  return sightline.intersectObjects(occluders, false).length === 0;
}

export function createLandmarks(objects, camera, onSelect, dynamicAnchor, {
  landingSites = {},
  onLanding = () => {},
  isLandingSiteActive = () => true,
  isEasterEggActive = () => false,
} = {}) {
  const container = document.getElementById("landmark-markers");
  const picker = document.getElementById("landmark-select");
  const preview = createLandmarkPreview(container);
  let bodyId = null;
  let active = null;
  let markers = [];
  let landingMarkers = [];
  let shadows = true;
  const frameFor = feature => objects.has(bodyId) ? landmarkFrame(feature, objects.get(bodyId), dynamicAnchor, shadows) : null;
  picker.addEventListener("change", () => onSelect(picker.value));

  return {
    setBody(id) {
      preview.close();
      bodyId = id;
      active = null;
      const features = landmarks[id] || [];
      picker.replaceChildren(
        new Option("选择地标", ""),
        ...features.map((feature) => new Option(feature.name, feature.id)),
      );
      picker.parentElement.hidden = features.length === 0;
      container.replaceChildren(preview.element);
      landingMarkers = [];
      markers = features.map((feature) => {
        const button = document.createElement("button");
        button.className = "landmark-marker";
        button.setAttribute("aria-label", `定位${feature.name}`);
        button.setAttribute("aria-pressed", "false");
        button.dataset.landmark = feature.id;
        if (feature.easterEgg) button.dataset.easterEgg = feature.easterEgg;
        const dot = document.createElement("span");
        dot.className = "landmark-dot";
        const label = document.createElement("span");
        label.className = "landmark-name";
        label.textContent = feature.name;
        button.append(dot, label);
        button.addEventListener("click", () => onSelect(feature.id));
        container.append(button);
        const marker = { feature, button, label, option: picker.options[features.indexOf(feature) + 1], available: false, x: 0, y: 0, visible: false };
        preview.bind(marker, id);
        return marker;
      });
      // A body may carry more than one site; each gets its own pin, and the
      // collision pass in update() keeps overlapping labels apart.
      landingMarkers = Object.values(landingSites).filter((site) => site.id === id).map((site) => {
        const button = document.createElement("button");
        button.className = site.easterEgg ? "landmark-marker landing-marker landing-marker-2077" : "landmark-marker landing-marker";
        button.setAttribute("aria-label", `降落到${site.name}表面 · ${site.title}`);
        button.dataset.landingSite = site.siteId;
        button.dataset.landingBody = site.id;
        if (site.easterEgg) button.dataset.easterEgg = site.easterEgg;
        button.hidden = true;
        const pin = createElement(MapPin, { 'aria-hidden': 'true', width: 13, height: 13 });
        const label = document.createElement("span");
        label.className = "landmark-name";
        label.textContent = `降落 · ${site.title}`;
        button.setAttribute("aria-description", `${Math.abs(site.latitude)}°${site.latitude < 0 ? 'S' : 'N'} / ${site.longitude}°E`);
        button.append(pin, label);
        const marker = { site, button, label, x: 0, y: 0, visible: false, exposed: false, enabled: false, active: !site.easterEgg };
        button.addEventListener("click", () => {
          if (marker.active && marker.enabled && marker.visible && !button.disabled) onLanding(site.id, site.siteId);
        });
        preview.bind(marker, id);
        container.append(button);
        return marker;
      });
    },
    select(id) {
      preview.close();
      const feature = (landmarks[bodyId] || []).find((feature) => feature.id === id);
      active = feature && frameFor(feature) ? feature : null;
      picker.value = active?.id || "";
      for (const marker of markers) {
        marker.button.classList.toggle("active", marker.feature === active);
        marker.button.setAttribute(
          "aria-pressed",
          String(marker.feature === active),
        );
      }
      return active;
    },
    setLandingAvailable(enabled) {
      if (!enabled) preview.closeLanding();
      for (const marker of landingMarkers) {
        marker.enabled = Boolean(enabled);
        marker.button.setAttribute("aria-disabled", String(!enabled));
        marker.button.tabIndex = enabled ? 0 : -1;
      }
    },
    setLandingBusy(busy) {
      if (busy) preview.closeLanding();
      for (const marker of landingMarkers) marker.button.disabled = Boolean(busy);
    },
    focusLanding(siteId) {
      const marker = landingMarkers.find((entry) => (siteId ? entry.site.siteId === siteId : true) && entry.active && entry.enabled && entry.visible);
      if (marker) marker.button.focus({ preventScroll: true });
      else {
        const info = document.getElementById('body-details-button');
        (info.checkVisibility() ? info : document.getElementById('landmark-brief-close')).focus({ preventScroll: true });
      }
    },
    focusActive() {
      const marker = markers.find(marker => marker.feature === active && marker.visible);
      if (marker) marker.button.focus({ preventScroll: true });
      else document.getElementById('observation-settings').querySelector('summary').focus({ preventScroll: true });
    },
    get active() {
      return active;
    },
    get frame() { return active ? frameFor(active) : null; },
    update({ width, height, hidden, reserved, shadows: showShadows }) {
      shadows = showShadows;
      const body = objects.get(bodyId);
      const occupied = [];
      const easterActive = Boolean(isEasterEggActive());
      const priority = marker => marker.feature === active ? 2 : marker.site ? (marker.site.easterEgg ? 1.5 : 1) : 0;
      // Two sites on one body compete for the same space when the body is small.
      // The one facing the camera claims it first, so rotating to a site reveals it.
      const facing = marker => {
        if (!marker.site || !body) return 0;
        const frame = landingFrame(marker.site, body);
        if (!frame) return 0;
        const towardCamera = camera.position.clone().sub(frame.point);
        return frame.direction.dot(towardCamera.normalize());
      };
      for (const marker of [...markers, ...landingMarkers].sort((a, b) => priority(b) - priority(a) || facing(b) - facing(a))) {
        marker.visible = false;
        if (marker.site) {
          marker.active = Boolean(isLandingSiteActive(marker.site));
          if (!marker.active) {
            marker.available = false;
            marker.exposed = false;
            marker.button.hidden = true;
            continue;
          }
        }
        if (marker.feature?.easterEgg) {
          marker.button.classList.toggle("landmark-marker-2077", easterActive);
        }
        const frame = marker.site ? body && landingFrame(marker.site, body) : frameFor(marker.feature);
        marker.available = Boolean(frame);
        if (marker.option) {
          marker.option.disabled = !frame;
          marker.option.hidden = !frame;
        }
        if (marker.site) marker.exposed = Boolean(frame && body.physicalAvailable && landingPointVisible(frame, body, camera.position, objects.values()));
        if (!hidden && body && frame && (!marker.site || (marker.active && marker.enabled && marker.exposed))) {
          const point = frame.point;
          const normal = point.clone().sub(body.root.position).normalize();
          const towardCamera = camera.position.clone().sub(point);
          const projected = point.clone().project(camera);
          const x = (projected.x * 0.5 + 0.5) * width;
          const y = (-projected.y * 0.5 + 0.5) * height;
          const onFrontSide =
            normal.dot(towardCamera) > 0 ||
            (marker.feature?.dynamic && (
              camera.position.distanceTo(point) < camera.position.distanceTo(body.root.position) ||
              point.clone().sub(camera.position).normalize().cross(body.root.position.clone().sub(camera.position)).length() > body.radius
            ));
          if (onFrontSide && projected.z > -1 && projected.z < 1) {
            // Include the entire label in collision checks, including on touch screens.
            // Try the preferred label side first, then the opposite side so a nearby
            // landing pin (such as Tycho rim beside Tycho crater) flips cleanly instead
            // of getting swallowed by the active landmark label.
            marker.button.hidden = false;
            const labelWidth = Math.ceil(marker.label.getBoundingClientRect().width) || marker.label.textContent.length * 11 + 12;
            const preferLeft = x + 11 + labelWidth > width - 16;
            // Keep the pin on the true pole but move its label off the rotating
            // clouds. Fall back to normal placement if either side is crowded.
            const clearance = marker.feature === active && active?.labelClearance;
            const gap = clearance ? Math.floor(Math.min(width/2 - labelWidth - 16,
              clearance * body.radius * height * camera.projectionMatrix.elements[5] / (2 * towardCamera.length()))) : 11;
            const boxOverlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
            let chosen = null;
            placement: for (const inset of gap > 11 ? [gap, 11] : [11]) for (const leftLabel of [preferLeft, !preferLeft]) {
              const fullBounds = {
                left: x - (leftLabel ? inset + labelWidth : 22),
                right: x + (leftLabel ? 22 : inset + labelWidth),
                top: y - 22,
                bottom: y + 22,
              };
              if (
                fullBounds.left <= 12 ||
                fullBounds.right >= width - 12 ||
                fullBounds.top <= 12 ||
                fullBounds.bottom >= height - 12 ||
                reserved.some((r) => boxOverlap(fullBounds, r))
              ) {
                continue;
              }
              const pillBounds = leftLabel
                ? { left: x - inset - labelWidth, right: x - inset, top: y - 14, bottom: y + 14 }
                : { left: x + inset, right: x + inset + labelWidth, top: y - 14, bottom: y + 14 };
              const dotBounds = { left: x - 5, right: x + 5, top: y - 5, bottom: y + 5 };
              const collides = occupied.some((entry) => {
                // Allow a landing pin and a distinct landmark on opposite label sides to
                // coexist near the same crater rim as long as neither label pill collides.
                const oppositeCrossKind = Boolean(marker.site) !== Boolean(entry.isSite) && entry.leftLabel !== leftLabel;
                if (oppositeCrossKind) {
                  return boxOverlap(pillBounds, entry.pill) || boxOverlap(pillBounds, entry.dot) || boxOverlap(entry.pill, dotBounds);
                }
                return boxOverlap(fullBounds, entry.full);
              });
              if (!collides) {
                chosen = {
                  inset,
                  leftLabel,
                  full: fullBounds,
                  pill: pillBounds,
                  dot: dotBounds,
                  isSite: Boolean(marker.site),
                };
                break placement;
              }
            }
            if (chosen) {
              marker.visible = true;
              marker.bounds = chosen.full;
              marker.x = x;
              marker.y = y;
              marker.button.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
              marker.button.classList.toggle("label-left", chosen.leftLabel);
              if (marker.feature?.labelClearance)
                marker.button.style.setProperty('--leader', (chosen.inset - 11) + 'px');
              occupied.push(chosen);
            } else {
              marker.x = x;
              marker.y = y;
            }
          }
        }
        marker.button.hidden = !marker.visible;
      }
      preview.update({ width, height, reserved, occupied });
    },
    dispose: preview.dispose,
    snapshot() {
      return {
        body: bodyId,
        active: active?.id || null,
        markers: markers.map(({ feature, x, y, visible, available }) => ({
          id: feature.id,
          x,
          y,
          visible,
          available,
        })),
        landing: landingMarkers
          .filter((entry) => entry.active)
          .map(({ site, x, y, visible, exposed, enabled }) => ({ siteId: site.siteId, body: bodyId, latitude: site.latitude, longitude: site.longitude, visible, exposed, enabled, x, y })),
      };
    },
  };
}
