# 观测实验室缩略图

十图取材自图鉴自身的实验，不是十幅天文摄影。火星样本图来自任务影像，其余为实验画面，包含基于观测数据的几何重建及明确标注的示意。

## 取景

| 文件名（不含 .webp） | 画面与边界 |
| --- | --- |
| cassini | [E-21 南极飞行](src/missions/CASSINI_VIEW.md)，NASA 卡西尼 B 型模型及冰羽近景重建；不是机载相机照片。 |
| phobos | 同一时刻两个火卫一站点的模拟日食；依据 JPL MAR099 星历和火星扁球轮廓。 |
| rings | [土星环 UVIS 剖面](src/missions/RINGS_DATA.md)，119,000 km、仰角 18°。蓝色虚拟星透过卡西尼缝，不是掩星实拍。 |
| samples | [三岔口实景和样本管照片](src/mars-samples/README.md)，为 NASA/JPL 搜寻实验实际采用的影像。 |
| mars-loop | 地球追过火星实验，模型相机与天体不按真实尺度展示。星表来自 [David Nash / Astronexus · HYG v4.1](../public/solar-system/sky/README.md)，派生星图遵循 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。 |
| jupiter | 2015-01-24 地球接收时间 06:40:10 UTC，关标注。取两次观测之间的几何模拟，不是哈勃照片，云图不代表当日云况。 |
| echo | 共用时钟的月球与火星光程模拟，来自[当次互动取景](src/sky-lab/SCENE_FRAMES.md)，不是真实通信。 |
| earth-eclipse | [日全食的地面视角](src/sky-lab/SCENE_FRAMES.md)，用模型和示意风景表现日冕，不是实拍或当地观测指南。 |
| venus | 2024-10-15 与 2025-02-20 金星，以相同角尺裁出两帧，分别居中拼合。 |
| analemma | [地球与火星的固定钟点叠拍](src/sky-lab/SCENE_FRAMES.md)；地貌是项目观景用拼景，日迹来自各自钟点的计算。 |

地球与火星图标、地球日间底图沿用项目 [Solar System Scope](https://www.solarsystemscope.com/textures/) 纹理（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)），经缩放、裁切或重投影。其余纹理及星历来源沿用各实验资料页。

## 复现与验收

初版取景基准为本地 **8bb737b** 的 1440×900 桌面布局，DPR 1。下面的旧脚本只用于复现该版，不应用其 `--write` 覆盖现有缩略图。新画面见各模块文档；回声、日食、日行迹可用 `scripts/capture-sky-scenes.mjs` 实景取帧。脚本不在访问实验室时运行，也不应指向公网。

1. 在图鉴项目根目录运行 `npm run build` 和 `npm run preview -- --port 4173 --strictPort`。
2. 在含制作脚本、同一批 WATSON 原始切片的项目根目录运行 `node scripts/build-observatory-thumbnails.mjs`。若端口不同，设置 ATLAS_URL 为对应回环地址。
3. 逐张检查 `test-results/observatory-thumbs/contact.png`（原尺寸）和 `small.png`（128×72）。调整构图只改脚本中的观测控件、取景框或读数可见性，不拉伸轨迹或分开缩放比较对象。
4. 确认后加 `--write` 重跑，核对两张联系表和十个同名 WebP。浏览器、字体、GPU 会造成细微像素差别。若视口布局或默认状态变化，先复查各裁框再更新。
