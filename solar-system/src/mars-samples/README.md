# 毅力号 · 三岔口样本库

由太阳系实验室按需导入 `index.js`，调用 `openMarsSamples({ signal, onClose, solar })`。退出只调用一次 `onClose`；取消或主动 `dispose()` 不回调。只有用户点「从地面回望样本库」才交给宿主的 `solar.openSurface('mars-three-forks')` 关闭并进入已有落点。地图拖动、看图、切换火星日都不改太阳系时钟或镜头。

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
- [NASA/JPL-Caltech/MSSS · PIA25738](https://www.jpl.nasa.gov/images/pia25738-watsons-photomontage-of-mars-sample-depot/)：依图 A 的名称与 Sol 对照投放表，从 6000×3296 拼图逐管截取 470×290 原生像素，转 WebP，不生成或修改地物。按需请求，首开只有底图和当前照片。近照角度与北向地图不同。遵照 [JPL 图像用法与署名](https://www.jpl.nasa.gov/jpl-image-use-policy/)，不暗示机构背书。
- 样本说明：[Herd 等，PNAS 2025，表 1](https://doi.org/10.1073/pnas.2404255121)、[Roubion](https://www.jpl.nasa.gov/videos/meet-the-mars-samples-roubion-sample-1/)、[末支见证管](https://science.nasa.gov/resource/watson-documents-final-tube-dropped-at-three-forks-sample-depot/)。编号 1–10 为当地投放次序，不是采集序号。不预测回收安排。

## 重建与验收

从项目根目录运行：

- `node scripts/prepare-mars-samples.mjs --download` 获取公开原始记录，缓存在 Git 忽略的 `work/mars-depot/`；已有缓存时省略 `--download`。若底图、标注图或配准文件哈希变化，必须重新核查后再生成。MMGIS 增补记录时复核输出的站点和路径差异。
- `npx --no-install tsx --test solar-system/tests/mars-samples.test.js` 核对车位、事件、坐标换算、去重与观景点。
- `node scripts/verify-mars-samples.mjs` 在内存中打包模块，用本地 Edge 检查桌面、手机及横屏两种图层的 10 个落点、拖动、触控缩放、键盘、缺图降级、关闭及地表交接。仅模拟宿主回调，并不代替宿主真实地表联调。图像写入 `test-results/mars-samples/verified/`。
