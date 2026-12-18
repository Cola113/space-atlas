# 创生之柱（M16）与 TRAPPIST-1 观测站

本观测站是星际图鉴的第五个独立深空场景，包含两项并列观测目的地：

## 1. 创生之柱（M16 / NGC 6611）

- **官方影像来源**：
  - 哈勃 WFC3 可见光：`heic1501a`（NASA, ESA/Hubble & Hubble Heritage Team, CC BY 4.0）
  - 韦布 JWST NIRCam 近红外：`weic2216b`（NASA, ESA, CSA, STScI, CC BY 4.0）
  - 韦布 JWST MIRI 中红外（7.7–15 μm）：`weic2218a`（NASA, ESA, CSA, STScI, CC BY 4.0）
- **离线高精度配准**：通过 `scripts/build-pillars-assets.py` 基于 19 颗真实共视恒星质心刚性配准至 `2048×2048` 网格（`RMS = 0.488 px`，最大残差 `1.197 px`，100% 共同覆盖，对应约 `2.28′ ≈ 4.3 光年` 视场）。完整哈希与仿射矩阵记录于 `public/pillars-of-creation/source.json`。
### 三维漫游

[三维漫游](./?view=3d) 采用 [NASA 发布的 STScI 三维打印模型](https://science.nasa.gov/3d-resources/pillars-of-creation/)，制作者为 Leah Hustak 和 Ralf Crawford。正视图的左柱在模型中分成沿视线前后排列的两团云，可从侧面查看。[NASA 的多波段演示](https://science.nasa.gov/asset/hubble/the-pillars-of-creation-a-3d-multiwavelength-exploration/)介绍了这种空间解释。

- 在项目根目录下载 [Pillars of Creation (full).stl](https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/printable/pillars-of-creation/Pillars%20of%20Creation%20(full).stl) 至 `work/atlas-flight/full.stl`。安装 NumPy 和 SciPy 后运行 `python scripts/build-pillars-volume.py work/atlas-flight/full.stl`。输入、输出校验值及坐标变换记录在 [volume.json](../public/pillars-of-creation/volume.json)。
- 脚本去掉打印底座，在第三柱支撑格栅位置以水平截面的凸包近似补齐柱身，计算 192 × 192 × 320 的带符号距离场，压缩为 `volume.bin`。在浏览器进入三维视图时才加载。旧的 `dust-field.webp` 保留为二维影像衍生物。
- WebGL 2 沿每个像素的视线积累尘云的发光与消光。云底、细小轮廓、密度、星点、配色和透光变化均由程序创作。三维模型采用展示坐标，不能用来量距或逐星对应实拍。拉帘和融合视图仍使用配准影像。
- 点击「飞越导览」从正面进入柱间，再绕至侧面。可暂停、继续或拖动接管。四个取景按钮单独可用。拖动环绕，右键或双指拖动平移，滚轮或双指捏合缩放。WASD 飞行，Q / E 下降和上升，Shift 加速，H 隐藏界面，R 复位，Esc 返回对照。分享链接保存取景和环绕开关，导览中分享时保存当前机位。

## 2. TRAPPIST-1 七行星系统

行星半长轴、周期、半径与质量依据 [Agol 等（2021）](https://arxiv.org/abs/2010.01074)。轴倾角、轨道面和初始相位均作简化，宜居带和平衡温度为估算值，不能凭此判断行星存在海洋或生命。

- **共振轨道**按半长轴同比例绘制，星体放大。拖动可调整视角，滚轮或双指可缩放。默认每秒推进 0.18 天，支持暂停和 0.25、1、4 倍调速。
- **行星近景**可转动查看七颗行星。球面材质、云层、海洋和光照是程序绘制的艺术设想。
- **行星尺寸**在同一比例尺上对照七颗行星、地球和月球。地月使用太阳系场景已有的纹理。
- **1e 地表天空**从同步自转、零轴倾角的 1e 北纬 86°、主星正下点所在经线向主星观察。主星固定，邻星沿用轨道图的共面圆轨道相位，按相对位置投影并依距离遮挡。海岸与云层为静态艺术想象。未模拟大气折射或真实摄动，不能用于凌日预报。
