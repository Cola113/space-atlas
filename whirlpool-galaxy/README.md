# 涡状星系 · M51

入口是 `/whirlpool-galaxy/`。默认显示整个哈勃画幅。拖动平移、滚轮或双指缩放；键盘方向键平移，＋／－缩放，R 回全景，M 切换星系测距标尺（按 McQuinn 等 2016 TRGB 约 8.58 Mpc 测距与 `heic0506a` `9.6′` 视场实时测量两点角距与投影千光年跨度，提供星系核 ↔ 伴星系与主盘直径预设）。点标注可查看星系核、恒星形成区、伴星系或打开尘埃对照。关闭简介回到之前的取景。对照时可以拖白线，或聚焦分隔线后按方向键、Home、End；Esc 关闭。分享链接按图像坐标保存取景、标注和对照位置，优先于当前标签页的会话。

## 观测与处理

- [主星系和 NGC 5195 全景](https://esahubble.org/images/heic0506a/)：NASA, ESA, S. Beckwith (STScI), and The Hubble Heritage Team (STScI/AURA)。[NASA 影像说明](https://science.nasa.gov/asset/hubble/out-of-this-whirl-the-whirlpool-galaxy-m51-and-companion-galaxy/)。
- [局部可见光](https://esahubble.org/images/opo1103c/)：NASA, ESA, S. Beckwith (STScI) and the Hubble Heritage Team (STScI/AURA)。
- [局部尘埃图](https://esahubble.org/images/opo1103b/)：NASA, ESA, M. Regan and B. Whitmore (STScI) and R. Chandar (University of Toledo, USA)。[哈勃两幅局部图对照说明](https://esahubble.org/images/opo1103a/)。
- 图像采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。缩放、裁切、旋转、WebP 转码参数及原始和交付文件 SHA-256 见[素材清单](../public/whirlpool-galaxy/sources.json)。所有图片在站内读取，不需要连接外部数据接口。

全景是光学合成图，标注为近似图像位置。倍率相对于当前屏幕显示的全景，不是望远镜的物理倍率。中央对照采用另一组方向和范围不同的发布图，右图结合光学及近红外资料减去大部分星光，并非原始近红外曝光。局部两图经过相对旋转修正和共同裁切，只有这两图共用配准网格。清单中的区域残差只衡量局部影像的相对对齐，不代表绝对天文测量精度。图像不提供三维深度、实时演化或精密测光。

## 三维探索 · 由实拍引导的空间重建

点「三维探索」或直接打开 `/whirlpool-galaxy/?explore=1` 才加载 WebGL 2 模块和重建权重。相机停在两座星系的全景，不自动播放。退出、图形上下文丢失或重建加载失败后，原来的观测取景仍在。三维探索顶栏提供「分享」按钮，可将当前三维镜头姿态及差速模式进度编码为可复现观测链接；页面会话记录仍保留实拍取景状态。

- 单指或鼠标左键拖动环绕；双指同向滑动、右键或 Shift 拖动平移；滚轮、双指捏合或加减按钮拉近拉远。通常以光标或双指中点下的盘面为锚，接近地平线或边界时限制位移，避免镜头突然跳出星系。松开即停。
- 「全景」重新取景；「尘带」「星团」是探索起点，切换后仍能自由移动。画布聚焦时，方向键旋转、Shift 加方向键平移、＋／－推拉、Home 或 R 复位。右上角可重新打开操作说明。Esc 依次退出说明或差速模式、返回实拍。
- 重建依据为上列 [heic0506a](https://esahubble.org/images/heic0506a/)（署名、许可和处理记录见上）。离线运行 `node scripts/build-whirlpool-guide.mjs` 从 `overview.webp` 生成 `public/whirlpool-galaxy/field.webp`。四个通道分别引导旋臂发光、暗带消光、粉红发射区和蓝色星团的分布；这些来自发布合成图的相对权重，并非气体柱密度、精密测光或逐星位置。画面由体积和星点随视线重绘，不以彩色实拍贴片代替星系。
- `continuum.webp` 由同一脚本以宽 1600 像素、σ=18 像素的低通结果计算，仅保存 400 × 278 级别的单通道相对亮度。它约束两座星系中较老星族的宽广分布。着色器分别给这些星族、年轻星团和尘带分配不同厚度；星光穿过尘层时三个显示通道的衰减不同。色彩与曝光为展示近似，不是光谱反演或实测消光律。
- 归一化全景坐标 (u,v) 映射至示意盘面 x=(u−0.387125)×12.8、z=(v−0.485411)×8.8832、y=0。伴星系核在模型中偏至 y=−0.38。坐标、盘厚、前后关系、视角和曝光均为展示参数，未经三维反演。可对照 [NASA 的可视化说明](https://science.nasa.gov/asset/hubble/flyby-of-the-whirlpool-galaxy/)。
- 视线沿体积积分发光和吸收；星点只累计到自身深度的吸收。相机静止时停止持续重绘；性能不足时减少像素、采样和星点数，极低帧率或无 WebGL 2 时返回实拍。
- 「差速」是另行开启的示意，默认暂停。锁定镜头和背景后，两点沿示意圆弧以相同线速度前进，半径比 1:2，转角比 2:1。归一化时间 0–100% 可往返，对应 8 秒播放，不换算成真实年代。它不代表旋臂图样速度，也未拟合 M51 速度场，参见 [PAWS 关于非圆周运动的研究](https://arxiv.org/abs/1401.3759)。未模拟整盘或伴星系动力学。返回探索恢复此前的自由视角。

## 加载与验收

首屏仅预加载 1280 × 888 WebP。用户放大后按需解码 4000 × 2776 高清图，打开尘埃对照时才请求两张 1600 × 2155 图。高清图失败仍能使用全景；对照图失败可以单独重试。Canvas 按需重绘，像素上限约 300 万。

- `npm test`：路由、相机、链接、素材散列、像素取样和配准残差。
- `npm run build`，随后本地浏览器运行 `npm run test:visual -- --only=whirlpool,integration --no-build`：四屏、场景切换、焦点、分享、对照像素和错误恢复。
- 可用本地 WebGL 2 浏览器，在构建并启动预览后设置 `ATLAS_URL` 指向该服务，运行 `node scripts/verify-whirlpool-flight.mjs` 检查按需加载、静止无漂移、鼠标和双指手势、实际画面变动、示踪点、短屏让位、加载失败重试和降级。
- `node scripts/verify-whirlpool-projection.mjs` 在本机用独立长焦视角检查重建投影。按发布图的左右、上下和完整画幅对齐，分别对两座星系比较轻微平滑后的显示亮度。此检查不是天球坐标配准，也不把初始三维探索角度当作观测角度。
- 部署时应同步核查 Panstar 的无末尾斜杠重定向和发布自检列表。应用打包脚本会为 HTML、JS 和图像引用添加发布版本前缀；部署服务器上的配置不会随普通应用包自动更新。
