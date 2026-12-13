# 观测实验室缩略图

十图取材自图鉴自身的实验，不是十幅天文摄影。只有样本管直接裁自实拍，其余为交互画面：沿用实验中的观测数据、几何模型和显示近似。没有按照片生成新画面，没有新加地物或改动天体位置。

## 取景

| 文件名（不含 .webp） | 画面与边界 |
| --- | --- |
| cassini | [E-21 南极视角](src/missions/CASSINI_VIEW.md)，2015-10-28 最近点。保留航迹、位置光点与喷流示意；不是机载相机照片。 |
| phobos | 火卫一 311°E 观景点，2026-09-27 00:39:08 UTC 对准日缘。JPL MAR099 星历与火星扁球轮廓，分色增强的模拟日食。 |
| rings | [土星环 UVIS 剖面](src/missions/RINGS_DATA.md)，119,000 km、仰角 18°。蓝色虚拟星透过卡西尼缝，不是掩星实拍。 |
| samples | [NASA/JPL-Caltech/MSSS · WATSON PIA25738 图 A](https://www.jpl.nasa.gov/images/pia25738-watsons-photomontage-of-mars-sample-depot/)，[第 4 支 Roubion，Sol 666](src/mars-samples/README.md)，从既有 470×290 原生切片裁出 384×216，不作插值放大。 |
| mars-loop | 地心视角、放大回环，2025-03-26；按星历计算，恒星与方向标记不移动。星表来自 [David Nash / Astronexus · HYG v4.1](../public/solar-system/sky/README.md)，派生星图遵循 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。 |
| jupiter | 2015-01-24 地球接收时间 06:40:10 UTC，关标注。取两次观测之间的几何模拟，不是哈勃照片，云图不代表当日云况。 |
| echo | 地球与火星在 2026-12-12 及 2027-02-20 00 UTC 两组位置的光时示意；同为发出后 414 秒，上行去程、下行回程。压紧行距、隐去读数；两段距离仍服从共同标尺，星球图标不按真实尺度。 |
| earth-eclipse | [Fred Espenak / NASA GSFC](src/eclipse-2027/index.js) 2027-08-02 预测食带，10:00 UT。裁地球全景中的北非、地中海及阿拉伯半岛，不作当地观测预报。 |
| venus | 2024-10-15 与 2025-02-20 金星，以相同角尺裁出两帧，分别居中拼合。 |
| analemma | 当地平太阳时 12:00，地球与火星各自的太阳年轨迹，两侧同投影、同缩放裁切。 |

地球与火星图标、地球日间底图沿用项目 [Solar System Scope](https://www.solarsystemscope.com/textures/) 纹理（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)），经缩放、裁切或重投影。其余纹理及星历来源沿用各实验资料页。

## 复现与验收

取景基准为本地 **8bb737b** 的 1440×900 桌面布局，DPR 1。制作脚本在本机 Edge 经太阳系顶栏和十个入口拍摄，不会在访问实验室时运行。若布局已改动，可在独立工作树运行该版本的生产预览，将当前脚本的 ATLAS_URL 指向它。不要指向公网。

1. 在图鉴项目根目录运行 `npm run build` 和 `npm run preview -- --port 4173 --strictPort`。
2. 在含制作脚本、同一批 WATSON 原始切片的项目根目录运行 `node scripts/build-observatory-thumbnails.mjs`。若端口不同，设置 ATLAS_URL 为对应回环地址。
3. 逐张检查 `test-results/observatory-thumbs/contact.png`（原尺寸）和 `small.png`（128×72）。调整构图只改脚本中的观测控件、取景框或读数可见性，不拉伸轨迹或分开缩放比较对象。
4. 确认后加 `--write` 重跑，核对两张联系表和十个同名 WebP。浏览器、字体、GPU 会造成细微像素差别。若视口布局或默认状态变化，先复查各裁框再更新。
