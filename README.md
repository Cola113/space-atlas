# 星际图鉴 · Space Atlas

可交互的太阳系、黑洞与猎户座星云观测站。首页直接进入太阳系，点击左上角的「星际图鉴」切换目的地。三个场景保留各自的三维渲染、相机和观测工具，切换时保存当前标签页的观察位置及设置。

线上入口为 [space.colafun.xyz](https://space.colafun.xyz/) 和 [atlas.icola.cc](https://atlas.icola.cc/)。主线通过构建和单测后，GitHub Actions 自动发布到 Panstar，候选版本通过服务器检查后才接管流量。视觉检查独立运行。[Vercel 备用入口](https://space-atlas-pi.vercel.app/)。

首次访问时，太阳系默认隐藏星体名称、从 1971-08-01 17:00 UTC 以真实时间 1k× 流速运行，地球云层使用动态模拟；可手动切换为卫星观测。背景采用 HYG 真实亮星与经过压暗的 Gaia 银河图，星点保持细小，突出实际天体。黑洞默认开启镜头巡游，拖动或缩放即可接管镜头；系统开启减少动态效果时，初始运动暂停。当前标签页中已保存的观察状态优先恢复。

## 运行

需要 Node.js 22.12 或更高版本，以及支持 WebGL 2 的浏览器。

```sh
npm ci
npm run dev
```

打开终端给出的地址。`/solar-system/`、`/black-hole/` 和 `/orion-nebula/` 都支持直接访问、刷新和浏览器前进后退。切换菜单支持鼠标、触摸、键盘和全屏；减少动态效果的系统设置会关闭页面转场动画。

```sh
npm test
npm run build
npm start
```

正式服务默认位于 `http://127.0.0.1:3000`，同时提供构建后的网页和地球云图接口。`PORT`、`HOST` 可覆盖监听配置；对外托管时使用 `HOST=0.0.0.0`，并在前面配置 HTTPS 反向代理。

项目也包含 Vercel 配置：`vercel --prod` 会部署 `dist/` 静态场景，并把 `/api/clouds` 及其子路径交给 Node.js Serverless Function。函数在请求内完成刷新，使用临时缓存和 CDN 缓存；云图地址携带观测时间，落到不同实例时可重新获取，并通过内容哈希验证。上游移除历史帧或故障时返回失败，浏览器保留上次成功的影像。函数不依赖常驻定时器，没有访问时不产生周期轮询。

云图会在运行期间自动检查更新；`CLOUD_CACHE_DIR` 可指定持久缓存目录，默认为 `data/clouds/`。缓存不提交到 Git。数据源暂不可用时，接口返回状态并保留已有缓存，前端说明数据是否过期，不用模拟云伪装成实时观测。

仅上传 `dist/` 可提供三个三维场景，但**卫星云图功能还需要 Node 服务**，或将 `/api/clouds` 代理到该服务。当前构建面向域名根路径，不配置到任意深层子目录。

Panstar 的发布配置见 [deploy/panstar](deploy/panstar)。Nginx 直接提供网页和资源，独立的 systemd 服务处理实时云图。发布先归档版本资源、启动并检查新云图服务，再原子切换当前目录。切换后验证三个入口及云图接口，通过后停止并清理上一版本。已打开的页面可继续按提交版本读取站外归档中的资源，部署包记录在对应 GitHub Actions 构建产物中。

## 结构

```text
platform/                  场景注册表、统一导航、会话状态
solar-system/src/          太阳系、行星与卫星、动态与观测云层
solar-system/server/       EUMETSAT 云图处理与缓存
black-hole/src/            Schwarzschild 光线积分、吸积盘、截图与画质
orion-nebula/src/          三维密度场、体积云壁、自动巡游与截图
server/                    同域静态网页与云图 API 服务
public/shared/             黑洞使用的合成星空纹理
public/solar-system/       行星与卫星纹理、HYG 亮星与 Gaia 银河图
public/orion-nebula/       哈勃影像派生素材与来源记录
public/licenses/           第三方素材及库许可证
tests/                     平台状态与正式服务测试
scripts/                   星空生成和浏览器集成验证
```

采用多入口构建和页面级场景隔离。每页只导入本场景引擎，Three.js 和图标共享缓存；没有 iframe，也不会同时运行两套渲染循环。离开时保存场景会话并释放 GPU 资源。返回缓存页面时重新建立渲染上下文，按保存状态恢复；更换横竖屏时重新适配距离。太阳系卫星观测仍使用当前观测时间，黑洞保留其独立的无量纲模拟时间，两者不强行共享坐标或时间单位。

未来增加场景：新增独立的 `<scene-id>/index.html` 和引擎目录，在 `platform/scenes.js` 注册路径与能力，调用 `mountNavigation`，接入 `readSession` / `rememberScene`，提供退出时的清理。注册表同时生成构建入口和导航，新增模块不需要修改已有场景的渲染代码。新增跨场景功能应通过能力列表选择支持的场景；数据请求放入服务层，避免在场景着色器或导航中耦合接口。

## 验证

`npm test` 覆盖云图、日照、黑洞物理关系、计时和画质逻辑，以及星云镜头、状态隔离和正式路由。`npm run build` 包含黑洞、星云与平台 TypeScript 检查。

服务启动后执行 `npm run test:browser`，默认访问 `http://127.0.0.1:5190`；可通过 `ATLAS_URL` 覆盖。验证桌面、手机与矮视口、页面切换、状态恢复、按需加载及画布像素变化。截图与结果在 `test-results/`，不提交仓库。

## 数据与边界

后续开发遵循 [真实性标准](REALISM_STANDARD.md)：物理关系与地表天空尽量真实，观看方式允许调整，未知地貌注明重建。58 个天体的物理定义、共享位置与独立姿态已接入总览和九落点；1900—2100 年必要 JPL 数据随站分年加载。相机跟随自转默认关闭，选中天体后有独立文字开关。1/2/4/8× 地表望远镜只改变相机视场。具体来源和近似见[天体模型](solar-system/BODY_MODELS.md)、[地表科学校核](solar-system/GROUND_AUDIT.md)，加载及星云四档证据见[性能验收](PERFORMANCE_VALIDATION.md)。

猎户座星云参考哈勃合成影像构建三维云体，包含独立星点与尘埃消光。通过约 96 秒的自动巡游展示正面核心、云壁和远景；支持暂停与截图，不提供拖动或缩放。深度及星点距离为视觉示意。详情见 [星云说明](orion-nebula/README.md)。

太阳系轨道间距和天体大小采用展示比例，动态活动部分为示意；卫星云图带有来源、时间与缺测说明。太阳系背景使用 HYG v4.1 的 8,920 颗亮星（CC BY-SA 4.0）与滤波后的 Gaia EDR3 全天图（CC BY-SA 3.0 IGO），坐标随模拟日期转换，亮度与星点尺寸为显示近似。完整数据、许可和修改说明见 [星空数据](public/solar-system/sky/README.md)，可用 `node scripts/build-solar-sky.mjs` 重建，原始下载仅缓存到忽略提交的 `test-results/sky-sources/`。黑洞使用非旋转 Schwarzschild 模型，其背景仍为固定种子的合成星空，不是某个已观测黑洞的实时画面。

完整科学说明与素材来源见 [太阳系说明](solar-system/README.md) 和 [黑洞说明](black-hole/README.md)。行星贴图含 Solar System Scope 的 CC BY 4.0 素材，以及 NASA/JPL 等影像加工；详细作者、来源链接与修改方式均保留。黑洞星空纹理可通过 `node scripts/generate-stars.mjs` 重建。宣传视频、录制帧、临时日志、云图缓存与凭据不属于此应用源码。
