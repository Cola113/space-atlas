# 天宫空间站 · 地球轨道演示

在地球卡片选择「天宫空间站」，或在地球的观测链接后附加
`&station=tiangong`。可选 `&shot=dawn` 和 `&shot=city` 分别直达日出和长三角夜灯。
页面不主动获取实时轨道、天气或用户位置。离开后恢复之前的地球观测。与 2077 年
月球彩蛋无关。

## 轨道、时间与方向

- 轨道来源：[中国载人航天工程办公室，空间站轨道参数](https://www.cmse.gov.cn/gfgg/zgkjzgdcs/)。
  [2026-12-14 发布的预报压缩包](https://www.cmse.gov.cn/gfgg/zgkjzgdcs/202612/W020261214526940233576.zip)
  中的 BACC `CSS_OEM_20261214011203_0001.dat`；解压后 SHA-256
  `46ecad29f2b2d8de29d7b2a55d626d7ce28df7da2217626b8525c751b9cac242`。
  仅保留 08:28–10:28 UTC 的 31 个地心 EME2000 位置、速度结点，单位 km、km/s。
  运行 `node scripts/build-tiangong-pass.mjs <解压后的 dat 路径>` 可重建。
- 采用连续四个间隔 240 s 的状态构造七次 Hermite 插值并求解析导数；
  结点处位置和速度都与文件一致。不外推。把结点刻意减半到 480 s，
  对其余 13 个内部记录回代，最大位置偏差约 38.4 m，速度偏差约 0.109 m/s。
  这是对**同一份预报**的插值校验，不能代表预报与实际飞行的差异。
- 片段从一次降交点到下一次降交点，北京时间约 16:41:18–18:13:31，约 92 分 13 秒。
  中间还经过一次升交点。到终点停止，不把不同地面经度强行拼成循环。
  地球定向沿用 `physics/orientation.js`：Astronomy Engine 的视恒星时、岁差和章动，
  近似 UT1 = UTC，不计极移。地表按平均半径 6371.0084 km 的球体求交，坐标是地心经纬度。
  演示不用于测绘、过境预报或导航。
- 太阳向量由同历元的地心和空间站位置求出。日出、日落是太阳中心相对球形地球边缘
  的几何过零，不计大气折射。「看日出」从太阳上沿初露前 1.8 秒开始，
  从初露到完整升起约 8.39 秒。地球遮挡太阳圆面的比例与直射光强同步。
  可左右拖动画面或时间轴，前后细看这一分钟。松手保持当前时刻，「整圈」恢复整轨时间轴。
  长三角标记是北京时间 17:40:12 附近的星下点；地表已入夜，空间站仍有日照。
  在长三角切换舷窗和舱外时，过渡期间暂停走时，镜头方向、视场角及海岸线位置保持不变。
  舷窗和舱外相机共用同一个物理帧，行星显示间距不参与计算。
- 地球与空间站分用千米和米的坐标系，但共用视线和姿态基准。外部观察相机与空间站
  相隔数十米，这一小段平移不加入数百公里外的地球求交，故极近地平线仅供示意。
  舷窗是自由观察相机和独立三维窗框，不是实测舱内视场。

## 三维外形与光效

- 原创几何参考中国载人航天工程办公室公开的
  [空间站组合体照片](https://www.cmse.gov.cn/dmt/tj/tkyxz/202311/t20231127_54719.html)、
  [天和核心舱](https://www.cmse.gov.cn/fxrw/kjzthhxcrw/zhxw/202105/t20210507_47814.html)、
  [实验舱介绍](https://www.cnsa.gov.cn/n6758823/n6758838/c10087703/content.html)
  和[太阳翼介绍](https://www.cmse.gov.cn/xwzx/202211/t20221107_51357.html)。
  网页未嵌入这些照片。天和、问天、梦天、机械臂、来访飞船按教育展示需要简化；
  参考 2023 年照片的飞船轮廓，不是 2026 年当天实况停靠清单。问天、梦天实验舱的
  [柔性太阳翼](https://www.cmse.gov.cn/fxrw/mengtian/mtjj/202211/t20221106_51282.html)
  按太阳向量做理想双轴对日，其余三组做简化的单轴对日。主体按局部垂直、沿轨方向摆放，
  未读取飞行姿态遥测，也不模拟实际转角限制、帆板遮挡规避或操作规程。
- 点天和的舷窗进入舱内观察视角；点实验舱、飞船或太阳翼可以靠近查看。
  [问天小机械臂](https://www.cmse.gov.cn/xwzx/202207/t20220729_50472.html)
  示意抬起与收拢，[梦天货物气闸舱](https://www.cmse.gov.cn/xwzx/202211/t20221107_51364.html)
  示意打开舱盖并送出实验设备。再点一次可收回。动作由用户触发，位置、运动轨迹、
  载荷外观与时长均为教学示意，不是本次过境实际发生的任务。可对照
  [组合体在轨外观](https://www.cmse.gov.cn/xwzx/202306/t20230608_53862.html)。
- 主体仅使用参数化网格、程序化电池片与隔热层纹理。窗框另有弧面、密封圈、螺栓和
  随观察方向变化的近景视差。展陈补光有意让地影内的舱体可辨认。云底与地表分别求交；
  8.6 km 云高、细节噪声、散射、光晕、云影和曝光是示意，不代表当日天气或相机实拍。

## 影像、星表和许可

- 高清区域：[NASA GIBS](https://www.earthdata.nasa.gov/eosdis/science-system-description/eosdis-components/gibs)
  的 `BlueMarble_ShadedRelief`（马达加斯加南侧）
  与 `VIIRS_Black_Marble`（2016 年合成，安第斯山区和长三角）。
  [NASA Earth Observatory · Blue Marble](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/)；
  [Black Marble 夜灯](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/)。
  原始投影 EPSG:4326，每个区域直接拼接 8×4 张 512×512 瓦片，编码为 4096×2048 WebP，
  不做插值放大。瓦片链接、行列、地理边界及源字节摘要见 `tiles.json`。
  `node scripts/build-tiangong-tiles.mjs` 离线打包，不需要浏览器跨域访问。网页按区域加载，
  显存同时最多保留一张区域图，离开或请求过期时释放。
- 天宫首帧复用图鉴已解码的地球与云层，三个相同地理边界的 512×256 区域预览
  共约 24 KiB，随天宫模块加载。即使高清图还在路上也能拖动日出、进出舷窗、操作设备；
  原生区域图与全局高清底图就绪后替换预览，不重置镜头和时间。
  用 `node scripts/build-tiangong-previews.mjs` 可从上述 4K 源图重新生成预览。
- 全局底图及云掩膜：[Solar System Scope](https://www.solarsystemscope.com/textures/)，
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。使用项目内原有的
  8K 地图、紧凑视口 4K 转码版、2K 后备图、2K 云图和 NASA 2016 年全球夜灯。
  实时着色器会混合这些图层并调整色调、光照、云层覆盖与夜灯强度。
- 星空使用 David Nash / Astronexus 的 HYG v4.1，沿用项目内的 8920 星子集
  （载入前或失败时用 96 星）和 J2000 赤经赤纬；亮度压缩用于屏幕展示。
  [星表出处、改动与协议](../sky/README.md)，
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。

## 回归

- `node --import tsx --test solar-system/tests/tiangong.test.js`：
  轨道结点、抽稀回代、相机坐标、日夜关系、网格和太阳翼、GIBS 区域。
- 设置环境变量 `ATLAS_URL` 后运行 `node scripts/verify-tiangong.mjs`：
  从地球实际入口进入，验证点击网格、方向拖动、双指/滚轮缩放、停顿和播放、
  日出正反拖动和整轨时间轴、舷窗内外夜灯配准、舱外机构收展、太阳翼、
  资料弹窗、图形上下文恢复、返回恢复、重开、三个直达入口，
  另将高清地图请求全部挂起，验证预览图能参与飞行、灯火对齐和日出交互，放行后无跳时。
  截图和报告写入本地 `test-results/tiangong/`，不随网站分发。
