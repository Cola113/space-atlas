# 涡状星系 · M51

入口是 `/whirlpool-galaxy/`。默认显示整个哈勃画幅。拖动平移、滚轮或双指缩放；键盘方向键平移，＋／－缩放，R 回全景。点标注可查看星系核、恒星形成区、伴星系或打开尘埃对照。关闭简介回到之前的取景。对照时可以拖白线，或聚焦分隔线后按方向键、Home、End；Esc 关闭。分享链接按图像坐标保存取景、标注和对照位置，优先于当前标签页的会话。

## 观测与处理

- [主星系和 NGC 5195 全景](https://esahubble.org/images/heic0506a/)：NASA, ESA, S. Beckwith (STScI), and The Hubble Heritage Team (STScI/AURA)。[NASA 影像说明](https://science.nasa.gov/asset/hubble/out-of-this-whirl-the-whirlpool-galaxy-m51-and-companion-galaxy/)。
- [局部可见光](https://esahubble.org/images/opo1103c/)：NASA, ESA, S. Beckwith (STScI) and the Hubble Heritage Team (STScI/AURA)。
- [局部尘埃图](https://esahubble.org/images/opo1103b/)：NASA, ESA, M. Regan and B. Whitmore (STScI) and R. Chandar (University of Toledo, USA)。[哈勃两幅局部图对照说明](https://esahubble.org/images/opo1103a/)。
- 图像采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。缩放、裁切、旋转、WebP 转码参数及原始和交付文件 SHA-256 见[素材清单](../public/whirlpool-galaxy/sources.json)。所有图片在站内读取，不需要连接外部数据接口。

全景是光学合成图，标注为近似图像位置。倍率相对于当前屏幕显示的全景，不是望远镜的物理倍率。中央对照采用另一组方向和范围不同的发布图，右图结合光学及近红外资料减去大部分星光，并非原始近红外曝光。局部两图经过相对旋转修正和共同裁切，只有这两图共用配准网格。清单中的区域残差只衡量局部影像的相对对齐，不代表绝对天文测量精度。图像不提供三维深度、实时演化或精密测光。

## 加载与验收

首屏仅预加载 1280 × 888 WebP。用户放大后按需解码 4000 × 2776 高清图，打开尘埃对照时才请求两张 1600 × 2155 图。高清图失败仍能使用全景；对照图失败可以单独重试。Canvas 按需重绘，像素上限约 300 万。

- `npm test`：路由、相机、链接、素材散列、像素取样和配准残差。
- `npm run build`，随后本地浏览器运行 `npm run test:visual -- --only=whirlpool,integration --no-build`：四屏、场景切换、焦点、分享、对照像素和错误恢复。
- 部署时应同步核查 Panstar 的无末尾斜杠重定向和发布自检列表。应用打包脚本会为 HTML、JS 和图像引用添加发布版本前缀；部署服务器上的配置不会随普通应用包自动更新。
