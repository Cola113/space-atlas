# 卡西尼号 E-21：穿越冰羽

由观测实验室按需 `import('./missions/cassini.js')`，再 `await openCassini({signal, onClose, solar})`。
返回 `{dispose, snapshot}`。关闭按钮或最外层 Esc 先释放，再回调一次；宿主调用 `dispose()` 或中止 signal 不反向通知。任务独占一个临时模态框、WebGL 2 上下文、时钟与相机；不使用传入的 solar 状态，不改图鉴日期、播放速度或主画布。宿主可暂停自己的绘制。首次进入暂停在最近点前 12 秒，不自动播放。

## 先拖动，再读数

- 「冰泉」镜头先看卡西尼号接近南极喷流，穿过时拉近，离开时拉远。不显示轨迹线与数值。点飞船或「穿过冰泉」以 4× 飞到最近点后 14 秒；「倒放」按原轨迹回看。可随时暂停或反向，直接拖船则按投影位置调时。镜头跟随构图随位置变动，因此拾取计算每个候选时刻自己的观察点；正对航线或「跟着飞」时水平拖动调时。26 秒窗口与字幕切分只为展示，非喷流测定边界。
- 「更多」在相同 UTC、视角和播放方向打开仪器面板。动画中 `data-lab-play-state` 记所选目标时刻，`snapshot().utcMs` 是正在显示的时刻。
- 拖动冰面或星空旋转，滚轮或双指缩放，右键或双指平移。键盘聚焦画面后，方向键旋转、Shift + 方向键平移、加减缩放、Home 重置。
- 在「更多」中金色实线是已飞过的路，虚线是接下来的路。除跟随镜头外，可沿未被冰层挡住的轨迹直接拖动探测器。全程视角用真实端点做透视适配；转为手机竖屏时调整镜头，不更改轨道。
- 拖动六分钟时间尺，或切到最近点前后各 20 秒。时间尺上点蓝点跳到记录；方向键微调 0.1 秒，Shift + 方向键调 1 秒，Home/End 到窗口边界。金色菱形是当前时刻，蓝圈是时间最近的一笔仪器记录，显示各自的 UTC。点右边计数跳到该笔，左右键逐笔读数。
- 两个时钟的区别可在最近点直接检验：15:22:41.541 UTC 与上一笔 15:22:40.553 UTC 的 36 计数相隔 988 ms。下一笔 15:22:46.371 为 28。两笔之间没有补值。121 点均为 INMS、CSN、m/z 18 的 C2 原始计数，不代表气体浓度、特定分子鉴定或某一喷口的强度。
- [NASA/JPL 2017 年的任务分析](https://www.jpl.nasa.gov/news/nasa-missions-provide-new-insights-into-ocean-worlds-in-our-solar-system/)报告在这次飞越中探测到氢气。飞远字幕概述这项独立成果，并非从本页 m/z 18 样点推断氢气或按当下时钟触发的检测。
- 「跟随」以探测器位置为旋转中心，绝不冒充机载相机。「土星」朝土星方向构图；土星、环和土卫二按实际位置、大小独立绘制。「最近点」只改时间；重置键另行恢复当前视角。

## 真实性边界

- [轨迹、太阳与土星方向、采样来源及误差核验](CASSINI_DATA.md)。位置始终是 IAU_ENCELADUS 的公里数，渲染只做 `(x,y,z) → (x,z,-y)` 的旋转。飞船模型的机身锚点沿真实位置移动，缩放不影响位置；极远时和模型不可用时才显示定位光点。高度是到三轴参考面的法向距离。星空沿用图鉴 HYG 及示意银河，朝向和土星自转使用图鉴现有模型，不是恒星定位测量。
- [PIA18435 卡西尼号多波段彩色地图](https://science.nasa.gov/photojournal/color-maps-of-enceladus-2014/)（NASA/JPL-Caltech/Space Science Institute/Lunar and Planetary Institute），[现有贴图处理记录](../../../public/solar-system/textures/spacecraft-4k-provenance.json)。保留原图局部明暗，不将之解释为高程。默认使用 2K 层级，非节流桌面近看/跟随时才取 4K；星空、土星贴图与环影均不阻挡首个任务画面。土星进入视野时才请求其贴图和光深剖面。近景和约 23.8 万公里外的土星分开写深度，避免几乎侧视的环与球面发生深度冲突。
- 该时段南极在冬夜。太阳下点约北纬 25°；「暗面提亮」只是冷色曝光辅助，开关不影响太阳几何。阴影为近似，未求精确辐射度或土星反照。太阳、冰面、喷流光照与仪器数据分离。没有历史日照图的像素重建。
- 八个喷口的坐标、天顶角与方位角来自 [Tenishev 等（2014）表 2](https://doi.org/10.1002/2014JE004700) 引述的 Spitale 与 Porco（2007）。按行星面纬度和西经解椭球表面法向，方位角由北顺时针转向东。粒子速度、分布、显示尺寸和亮度都是示意，与 INMS 读数无关，不推断当时有哪些喷口在活动。用眼前颗粒至太阳的射线测试椭球遮挡。参考 [PIA07758](https://science.nasa.gov/resource/fountains-of-enceladus/) 和 [PIA12733](https://science.nasa.gov/resource/highlighting-plumes/) 看逆光层次，两图不是本次飞越同一时刻的影像。
- 观察构图参考 [NASA/JPL-Caltech 飞越插画](https://science.nasa.gov/resource/cassini-at-enceladus-illustration/)，不是同一飞行镜位的照片。八个喷口各绘制五层有深度的雾片，冰粒按三维位置单独遮挡。它们和飞船共用深度缓冲；反向走时粒子沿相同相位回退，未根据仪器读数模拟撞击。
- 冰图及飞船模型缺失均可重试，缺少高分辨率图保留 2K。无法创建 WebGL 2 或上下文丢失时保留时间尺、采样和出处，禁止无效的相机与播放操作。

## 卡西尼号模型与目录图

- 来源：[Cassini-Huygens (B)](https://science.nasa.gov/3d-resources/cassini-huygens-b/)，Michael Oberle，NASA/JPL/Solar System Simulator。使用已与惠更斯探测器分离的轨道器，原版未绘制隔热毯。飞船放大，近距限制显示大小以免遮住全屏。姿态在本场景坐标系中固定，是为了辨认天线和机身，未加载任务 CK；配色、补光和画面中的粒子尺寸均为示意。
- [原始 GLB](https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/model/cassini-huygens-%28b%29/Cassini-Huygens%20%28B%29.glb) 的 SHA-256 为 `4d344d9cacc2558f88744dcc2493cb47590905baf539e12d98cb05db652788f7`。在根目录执行 `node scripts/build-cassini-orbiter.mjs <原始GLB路径>`：项目自带的 Three Draco 解码器离线合并 306 组网格，保留 20,449 个顶点及 9,199 个三角面，量化坐标及法线、平滑反射面着色、填入示意色，输出 300,586 字节的 `cassini-b.bin`，SHA-256 为 `aac5452d37744306f30494e865678755f2aa09a1d72ef185c3b2b1e47165e20a`。运行时按需一次绘制，无远程请求或解码器下载。
- 目录图只取本场景画面，不使用插画或旧版金点取帧。桌面 1440×900，DPR 1，从「太阳系 → 观测实验室 → 飞过土卫二的冰泉」进入。等模型和 4K 冰图完成，依次点「更多 → 最近点 → 收起」，停在 15:22:41.541 UTC。以 `visibility:hidden` 隐藏 `.e21-head,.e21-marker,.e21-desk`，不改变占位；截取 `x=280, y=205, width=832, height=468`，Sharp 等比缩放至 384×216，以 WebP quality 92 输出 `public/solar-system/observatory-thumbs/cassini.webp`。

## 渲染复核

从仓库根目录执行：

```sh
node --import tsx --test solar-system/tests/cassini-*.test.js
node scripts/verify-cassini.mjs
```

第二条用项目的形状分包逻辑独立构建入口。在 Playwright 内拦截请求并从本地提供资源，不需要外站、后台服务或飞行内核。截图放入忽略提交的 `test-results/cassini/`，不代替宿主入口验收。桌面 1440×900，手机 390×844 / 320×568，横屏 640×360 / 568×320。核对拖船穿越与反向拖动、暂停及反向播放、模型和冰图失败重试、轨迹点选、单指旋转、双指平移与缩放、采样跳转、图层像素、播放、暂停无空转、关闭焦点、取消和失败路径。

以「跟随」视角截图的 x=16–84%、y=39–62% 窗口复核高光剪裁，三通道均 ≥250 的像素：桌面 2 / 202,860，390 手机 0 / 51,870，短横屏 0 / 36,624。这是显示剪裁检查，不是科学光度校准。另从实际太阳系入口核对上述三种视口的点击、拖动、反向暂停、查看仪器和返回时的太阳系时间、播放与选择状态。
