# 实验室：天空、回信与日行迹缩图

这三张卡片替代 [8bb737b 的旧取景](../../OBSERVATORY_THUMBNAILS.md)。取景来自各实验默认的互动场景，不是现场照片。木星和金星仍可按旧图所示观察卫星和同倍率圆面，沿用旧图。

* **earth-eclipse**：北非（[Fred Espenak / NASA GSFC](../eclipse-2027/index.js) 的 10:00 UT 中心线采样位置）。本地观测者的日月位置和接触时刻由 Astronomy Engine 计算。拖动到 `#umbra-phase=389`，留全食前最后一角日光。滑动速度在全食附近有意放慢，389 不是时刻或遮挡百分比。日月放大，地景、天色和日冕是场景绘制。
* **echo**：预设 A（2026-12-12 00:00 UTC）。`#echo-scrub=808` 是非线性时间尺位置，月球回信已到、火星回信仍在路上。只隐去文字和按钮底，保留星体、天线和信封；共用计时，不按距离比例。[Solar System Scope](https://www.solarsystemscope.com/textures/) 纹理按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 重新投影并调色，夜灯来自 [NASA Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/)，背景复用[图鉴的银河重建](../../../public/solar-system/sky/README.md)。
* **analemma**：两地当地平太阳时均为 12:00，拖到年末（668），各按 32 段取样间隔叠放。地球和火星画布按相同尺寸居中裁切后拼合。地表为[已有全景的局部](../../../public/surface/README.md)：冒纳凯阿是艺术重建；火星盖迪兹谷源自 [NASA/JPL-Caltech/MSSS PIA26410](https://www.jpl.nasa.gov/images/pia26410-curiositys-view-within-gediz-vallis-channel/)，原全景下方含补绘。两者只提供地貌提示，不能从缩图还原当地地平线。

在本版本根目录启动本地开发服或构建预览，设置 `ATLAS_URL` 至对应回环地址，执行 `node scripts/capture-sky-scenes.mjs`。脚本从太阳系顶栏进入实验，Edge 1440×900、DPR 1，按上述步骤取景。先检查 `test-results/sky-scenes/strip-384.png` 与 `strip-128.png`，确认后带 `--write` 重跑，复核两幅联系表。输出仅为这三个同名 384×216 WebP。
