# 毅力号 · 三岔口样本库

由太阳系实验室按需导入 `index.js`，调用 `openMarsSamples({ signal, onClose, solar })`。退出只调用一次 `onClose`；取消或主动 `dispose()` 不回调。只有用户点「更多 → 环顾火星地表」才交给宿主的 `solar.openSurface('mars-three-forks')` 关闭并进入已有落点。地图拖动、看图、切换火星日都不改太阳系时钟或镜头。

## 从全景走到管口

默认打开的是 Sol 693 拍下的样本库，不是某一投放日的模拟场景。点圆窗或实际落点，下面同步切换落地近照、管内实拍和故事。已选圆窗或「拉近看这支」调出该处的原像素局部，点框内的实物即可看机械臂拍的近照。「两支比一比」把两张封口前的照片放在一起，点按和拖动同时放大相应区域，不是打开封存的管子。默认是第 4 支落地的 Roubion，来自[第一次取样意外留下的火星空气](https://science.nasa.gov/resource/meet-the-mars-samples-roubion-sample-1/)。金黄的是管底，不是空气的颜色。

- **远景、圆窗与高清局部**：[NASA/JPL-Caltech/ASU/MSSS · PIA25736](https://www.jpl.nasa.gov/images/pia25736-perseverances-portrait-of-the-sample-depot/)（[NASA Science 镜像](https://science.nasa.gov/photojournal/perseverances-portrait-of-the-sample-depot/)），2023-01-31，Mastcam-Z 自然色拼图，368 帧。原始 JPEG 29705×20033，裁去无数据黑边，取左上 (3000,0)、25200×16200 的区域，缩至 3150×2025。按 Figure A 的名字和圆心对照，再逐支核对未标注原图。实拍原像素中心在 `frames.js`，不是经纬度；圆窗沿短线移开以便手指点击，位置只认线的另一端。圆窗截取边长 40–1080 像素的原图区域，最大边限 218；近看时按需请求原图中同中心的 1280×960 局部（最近的见证管为 2048×1536）。远处一支管在原图上可能仅有几十像素，界面放大不增加真实细节。远近分组和约 18 厘米管长也取自该图说明。
- **封口前**：[NASA/JPL-Caltech · PIA26643](https://science.nasa.gov/photojournal/the-33-sample-tubes-collected-by-perseverance/)，CacheCam 实拍拼图，12650×4200。读图上的英文名称配对，不按采集编号猜顺序。按本地投放顺序，图格为：Malay (8,1)，Mageik (6,2)，Crosswind Lake (10,2)，Roubion (2,1)，Coulettes (6,1)，Montdenier (3,1)，Bearwallow (4,2)，Skyland (1,2)，Atsah (10,1)，Amalik Witness (7,2)。这里按 **(列,行)，从 1 开始**。`prepare-photos.mjs` 用从 0 开始的同一组图格，各从格内 (55,180) 裁 1040×1040，缩为 720×720。Amalik 为第三支见证管 WB3，由 [NASA 样本清单](https://science.nasa.gov/mission/mars-2020-perseverance/mars-rock-samples/) 和 [PDS 初报 WB3](https://pds-geosciences.wustl.edu/missions/mars2020/Mars%202020%20Initial%20Reports%20Volume%202%20Release%202.pdf#page=149) 交叉核对。两管对照时，沉积岩 Bearwallow / Skyland 的相对粗细依据 [NASA 两个取样点对比](https://science.nasa.gov/resource/two-abrasion-patches-from-perseverance-at-jezero-delta/)，不能从屏幕像素量粒径。
- **目录缩图**：用同一支 Roubion 的 WATSON 落地近照 `watson-4.webp` 在 (70,32) 裁 384×216；另把 `cache-4.webp` 缩至 128×128，以圆形窗置于 (244,65)，用浅色细边标明画中画。两台相机、两个时刻，不是地上还有一个发光物。上述处理只裁切、缩小、加显示标注和转换 WebP，没有生成图像、补绘地形或重画管子。旧的地表环顾视角是独立入口，和这里的实拍原片不同。
- **按需**：只看目录不会下载样本数据。进入后才请求全景、十个轻量圆窗以及当前一对内外照片；未选样本、局部和车辙底图都按需获取。切换「更多」保留所选管子；车辙、管位原图和火星日只在那一层展示。这里的编号始终是当地投放次序。

## 两个不同的空间记录

- [NASA PDS Three Forks Depot Bundle](https://doi.org/10.17189/wmc5-cw60)，[归档入口](https://pds-geosciences.wustl.edu/missions/mars2020/three_forks_depot.htm)。
  [位置与事件表](https://pds-geosciences.wustl.edu/m2020/urn-nasa-pds-mars2020_sample_depot_three_forks/miscellaneous/sample_metadata/)
  的 `sample_tube_locations.xml` 明确规定经纬度是投管时的**车位**，不是管子落地的经纬度。RMC 地点编号均为 32；
  `sample_tube_event_sols.csv` 的 Bump Sol 是到站日，Drop Sol 是投放日。
  [投放时间](https://pds-geosciences.wustl.edu/m2020/urn-nasa-pds-mars2020_sample_depot_three_forks/data/sample_drop_events/sample_drop_timestamps.csv)
  为 LMST（当地平太阳时），保留原始毫秒，界面展示到秒。方位指管子由封口朝适配套、正北顺时针、整度，不是相机或车头的朝向。
- [NASA MMGIS 航点](https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json)与[分段轨迹](https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_traverse.json)：快照至 Sol 2063，分别为 711 条定位与 561 条线，原始 SHA-256 为 `c87cc7d5787622c5f9803073a25b54df45a47e2f6819846a15a0a0c1d35e2466`、`5eb11ca43b98f810c49642e88bbd401b3a34bf0093bea9f658011a4cb8ba66fc`。在线文件会追加后续任务，随代码仅发布经核对的局部记录。10 站按 RMC 与 PDS 逐条核对，坐标一致。重复的 32_482→32_580 在 Sol 667 和 668 的 SCLK 区间重叠；采用与航点、PDS 到站记录一致的 667。首末管之间（654–686）共 10 段、172 个原始轨迹点，段长合计约 121.64 米，不含进出场。滑块按火星日显示，行驶日停在该段末端；无新定位时保留上次记录，**不推测连续行驶时刻**。
- [PDS 轨道底图与配准标签](https://pds-geosciences.wustl.edu/m2020/urn-nasa-pds-mars2020_sample_depot_three_forks/miscellaneous/depot/)：`m20_orbital_map_three_forks.tiff`，720×800，0.25 米/像素。无损编码为灰度 WebP，保留原图黑色车辙；界面增强反差和暖色，仅为显示，非自然色。球心纬度、正东经，等距圆柱投影标准纬线 18.4663°，球半径 3396190 米，左上角投影米坐标 (4351988,1093915)。投影使用标签几何，不套用地球或 Web Mercator。比例尺随缩放更新，细网间隔 10 米，编号引线末端才是车位。显示小数位不代表绝对定位精度。
- Sol 693 只保留当天轨迹开头，到中途定位 32_1208 附近 (18.4534195° N, 77.40843777° E)，与旧落点一致，不是当天终点 32_1394。已有地表的 [PIA25736](https://science.nasa.gov/resource/perseverances-portrait-of-the-sample-depot/) 来自当天的 Mastcam-Z 拼图，实拍片段之外有补绘，不能据此精确定位样本。
- [NASA/JPL-Caltech · PIA25682](https://www.jpl.nasa.gov/images/pia25682-perseverances-three-forks-sample-depot-map/) 为已完成布放的管位图，区别于预备方案。以原图 998×777 像素尺寸转 WebP；交互热区取白圈圆心，**只有图像像素，无经纬度、比例尺或导航用途**。图上的车为原图固定注记，切换不跟随日期。
- [NASA/JPL-Caltech/MSSS · PIA25738](https://www.jpl.nasa.gov/images/pia25738-watsons-photomontage-of-mars-sample-depot/)：依图 A 的名称与 Sol 对照投放表，从 6000×3296 拼图逐管截取 470×290 原生像素，转 WebP，不生成或修改地物。按需请求，每次按名称切换近照。近照角度与北向地图不同。遵照 [JPL 图像用法与署名](https://www.jpl.nasa.gov/jpl-image-use-policy/)，不暗示机构背书。
- 样本说明：[Herd 等，PNAS 2025，表 1](https://doi.org/10.1073/pnas.2404255121)、[Roubion](https://www.jpl.nasa.gov/videos/meet-the-mars-samples-roubion-sample-1/)、[末支见证管](https://science.nasa.gov/resource/watson-documents-final-tube-dropped-at-three-forks-sample-depot/)。编号 1–10 为当地投放次序，不是采集序号。不预测回收安排。

## 重建与验收

从项目根目录运行：

- `node solar-system/src/mars-samples/prepare-photos.mjs --download` 取全景、标注和 CacheCam 拼图到 `work/mars-find-tubes/` 并核对 SHA-256，生成全景、圆窗、局部、管内照片与目录缩图。需先有 WATSON 的第 4 支近照（仓库中已包含）。已有缓存可省略 `--download`。
- `node scripts/prepare-mars-samples.mjs --download` 获取公开原始记录，缓存在 Git 忽略的 `work/mars-depot/`；已有缓存时省略 `--download`。若底图、标注图或配准文件哈希变化，必须重新核查后再生成。MMGIS 增补记录时复核输出的站点和路径差异。
- `npx --no-install tsx --test solar-system/tests/mars-samples.test.js` 核对车位、事件、坐标换算、去重与观景点。
- `node scripts/verify-mars-samples.mjs` 在内存中打包模块，用本地 Edge 检查 8 个视口下的真实落点点击、圆窗选管、10 组近照与管内联动、管内双图放大、缺图以及旧有两种图层的 10 个落点、拖动、触控缩放、键盘、缺图降级、关闭及地表交接。仅模拟宿主回调，并不代替宿主真实地表联调。图像写入 `test-results/mars-samples/verified/`。
