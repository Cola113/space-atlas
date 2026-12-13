# 实验室：天空、回信与日行迹缩图

这里保留五个独立实验台的历史取景与素材说明。现行目录由[全屏镜头统一取景](../../OBSERVATORY_THUMBNAILS.md)。

* **earth-eclipse**：北非（[Fred Espenak / NASA GSFC](../eclipse-2027/index.js) 的 10:00 UT 中心线采样位置）。本地观测者的日月位置和接触时刻由 Astronomy Engine 计算。拖动到 `#umbra-phase=389`，留全食前最后一角日光。滑动速度在全食附近有意放慢，389 不是时刻或遮挡百分比。日月等倍放大。日冕取自 NASA / Keegan Barber 的达拉斯日全食照片，日面取自同日 NASA / SDO 的 HMI 连续谱，二者均为 2024 年 4 月 8 日的历史外观。曝光与散射作显示调整。原件链接、尺寸、哈希、取景和处理见[观测纹理记录](../../../public/solar-system/eclipse/provenance.json)，将两个原件按记录中名称放在同一目录后运行 `node scripts/build-eclipse-plates.mjs <目录>`。
* **phobos** 从 00:39:00 UTC 前进 8 秒，在火卫一两处站点分别取同一时刻的太阳，窗口同步放大 1.25 倍后并排。火星遮挡几何采用 [JPL MAR099](../experiences/phobos.js) 等数据。日面复用地球日食的 SDO 历史纹理。
* **venus** 选择等倍对比，按 2024-10-15、2025-02-20 的顺序将两天的望远镜视野并排，太阳照明方向、亮面与直径由星历求得。采用图鉴金星云纹，未预测当天云况。
* **echo**：预设 A（2026-12-12 00:00 UTC）。`#echo-scrub=808` 是非线性时间尺位置，月球回信已到、火星回信仍在路上。只隐去文字和按钮底，保留星体、天线和脉冲；共用计时，不按距离比例。[Solar System Scope](https://www.solarsystemscope.com/textures/) 纹理按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 重新投影并调色，夜灯来自 [NASA Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/)，背景复用[图鉴的银河重建](../../../public/solar-system/sky/README.md)。
* **analemma**：两地当地平太阳时均为 12:00，拖到年末（668），各按 64 段取样间隔叠放。地球和火星画布按相同尺寸居中裁切后拼合。地表为[已有全景的局部](../../../public/surface/README.md)：冒纳凯阿山脊和云海为分层艺术重建；火星盖迪兹谷源自 [NASA/JPL-Caltech/MSSS PIA26410](https://www.jpl.nasa.gov/images/pia26410-curiositys-view-within-gediz-vallis-channel/)，原全景下方含补绘。两者只提供地貌提示，不能从缩图还原当地地平线。

在本版本根目录启动本地开发服或构建预览，设置 `ATLAS_URL` 至对应回环地址，执行 `node scripts/capture-sky-scenes.mjs`。脚本从太阳系顶栏进入实验，Edge 1440×900、DPR 1，按上述步骤取景。检查 `test-results/sky-scenes/strip-384.png` 与 `strip-128.png`。旧脚本的 `--write` 会替换同名目录图片。更新现行目录请使用 `scripts/build-observatory-thumbnails.mjs`。
