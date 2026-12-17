# 观测实验室缩略图

现行十张图从实验室全屏镜头隐藏控件后截取。月球天平动、旅行者借力、木卫共振、地球四季、土卫共轨、韦布和等面积定律取自三维场景。旅行者取木星近景，等面积定律取火星进度 1340，光迹由三维场景实时渲染。镜头缩放记录在脚本中。脚本中的数值是进度条位置，范围 0 到 2000，不代表时间或距离。

## 首批十项取景记录

下表保留旧图的资料出处。当前实验室继续使用其中的 echo、mars-loop 和 analemma。其余七项现从推荐奇观进入。

| 文件名（不含 .webp） | 画面与边界 |
| --- | --- |
| cassini | [E-21 南极飞行](src/missions/CASSINI_VIEW.md)，NASA 卡西尼 B 型模型及冰羽近景重建；不是机载相机照片。 |
| phobos | 东经 311° 的火卫一模拟日食，采用 JPL MAR099 星历、火星扁球轮廓与 [SDO 历史日面纹理](src/sky-lab/SCENE_FRAMES.md)。 |
| rings | [土星环 UVIS 剖面](src/missions/RINGS_DATA.md)，119,000 km、仰角 18°。虚拟星透过卡西尼缝，不是掩星实拍。 |
| samples | [三岔口实景和样本管照片](src/mars-samples/README.md)，为 NASA/JPL 搜寻实验实际采用的影像。 |
| mars-loop | 地球追过火星的过程中，按 5 天间隔叠加火星在星空中的位置。星表来自 [David Nash / Astronexus · HYG v4.1](../public/solar-system/sky/README.md)，派生星图遵循 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。 |
| jupiter | 2015-01-24 地球接收时间 06:31:00 UTC，关标注。取两次观测之间的几何模拟，不是哈勃照片，云图不代表当日云况。 |
| echo | 发射后月球回信已到，信号仍在前往火星。天体位置、光照和脉冲为示意，沿用[图鉴纹理与银河背景](src/sky-lab/SCENE_FRAMES.md)。 |
| earth-eclipse | [北非站食甚](src/sky-lab/SCENE_FRAMES.md)，NASA 2024 年观测影像叠加 2027 年站心遮挡模拟。 |
| venus | 固定角尺下的昏星，亮面与视直径按星历计算，云纹用于显示。 |
| analemma | 地球当地平太阳时 08:00 的全年叠曝模拟，地景沿用[既有全景](src/sky-lab/SCENE_FRAMES.md)；地貌是项目观景用拼景，日迹来自各自钟点的计算。 |

地球与火星图标、地球日间底图沿用项目 [Solar System Scope](https://www.solarsystemscope.com/textures/) 纹理（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)），经缩放、裁切或重投影。其余纹理及星历来源沿用各实验资料页。

## 复现与验收

本地生产预览使用 1440×810 桌面布局，DPR 1。脚本打开十个项目并拖到指定镜头，完成取景后等比缩小至 384×216。浏览目录时只加载这些静态图。

1. 在图鉴项目根目录运行 `npm run build` 和 `npm run preview -- --port 4173 --strictPort`。
2. 在项目根目录运行 `node scripts/build-observatory-thumbnails.mjs`。若端口不同，设置 ATLAS_URL 为对应回环地址。
3. 逐张检查 `test-results/observatory-thumbs/contact.png`（原尺寸）和 `small.png`（128×72）。调整构图只改脚本中的观测控件、取景框或读数可见性，不拉伸轨迹或分开缩放比较对象。
4. 确认后加 `--write` 重跑，核对两张联系表和十个同名 WebP。浏览器、字体、GPU 会造成细微像素差别。若视口布局或默认状态变化，先复查各裁框再更新。
