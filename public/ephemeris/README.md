# 本地 JPL 星历

## 2026-12-11 新增地表观景所用星历

- 土卫三、天卫二、火卫二分别加入 SAT441、URA184 和 MAR099 年份包，对应 NAIF 603、702 和 402。加载路径沿用三个系统现有的包，边界锚点与系数一起更新。
- 本努采用 [OSIRIS-REx 任务参考 SPK](https://naif.jpl.nasa.gov/pub/naif/ORX/kernels/spk/bennu_refdrmc_v1.bsp) 的 2016—2022 完整年，范围外用最近边界的二体状态外推，公开界面注明近似。
- 67P 使用 [Horizons](https://ssd.jpl.nasa.gov/horizons/) 记录 90000702 的任务回归解。1900—2100 的编码按 32 天窗口和 19 阶多项式转换，实测源残差最大 0.0027 km。日期离菲莱任务越远，外推轨道和自转的观测约束越弱。落地期的自转仍采用从 2014 年 8—9 月外推的 Cheops 姿态。

## 2026-12-07 扩展八颗天体星历（土卫一/七/十八、木卫五/十六、海卫八、灶神星、妊神星）

配合九处新地表落点批次，将 8 颗此前采用固定平均椭圆的天体升级为 NASA/JPL 真实星历年份包，本地星历库增至 **11 套系统、2,110 个年份包（合计 330.79 MiB）**，全库 `18,694` 个独立编码对照点最大位置差 `0.066720 km`（< 0.1 km）：

- **土星 `saturn`（`SAT441`，1900—2100，52.31 MiB，最大界 `0.085810 km`）**：在既有 `602`/`606`/`608`/`699` 基础上并入 NAIF `601`（土卫一）与 `607`（土卫七），均保留原生 Chebyshev 段。
- **木星内卫星 `jupiter`（`JUP365`，1900—2100，73.81 MiB，最大界 `0.019036 km`）**：提取 NAIF `505`（木卫五）、`516`（木卫十六）与 `599`（木星中心）相对木星质心 `5` 的原生多项式。
- **海卫八 `proteus`（`NEP098` 第 3 部分，1900—2100，31.83 MiB，最大界 `0.009949 km`）**：提取 NAIF `808`/`899` 相对海王星质心 `8`，按 12 小时 / 15 阶无损重表达为统一格式（独立检验残差 `0.000066 km`）。
- **土卫十八 `pan`（`SAT415`，1950—2049 共 100 年，30.62 MiB，最大界 `0.011999 km`）**：NAIF `SAT415`（及 Horizons `618`）有效覆盖为 1949-12-26 至 2050-01-10，故独立按 6 小时 / 15 阶重表达为 1950—2049 年份包（源残差 `0.000022 km`），1950 前与 2049 后自动走最近边界二体开普勒锚点并标注近似。注意旅行者时代 `PCK00011` 自转速率（`626.044°/d`）与卡西尼 `SAT415` 轨道平均运动（`626.0317°/d`）存在约 `4.5°/yr` 的文献级缓慢漂移，代码保持两者独立、不伪造强制锁定。
- **灶神星 `vesta`（Horizons SPK `2000004`，1900—2100，1.21 MiB，双精度，源残差 `0.000256 km`）**与 **妊神星 `haumea`（Horizons SPK `2136108`，1900—2100，1.21 MiB，双精度，源残差 `0.000238 km`）**：沿用 `scripts/build-small-body-ephemeris.py` 经 CSPICE 按 32 天窗口、19 阶 Chebyshev 换表示。
- **边界锚点**：`scripts/build-kepler-anchors.mjs` 同步写入新增卫星与小天体的 `gm_de440.tpc` 边界状态至 `solar-system/src/physics/kepler-anchors.json`；`EphemerisStore` 默认缓存槽位相应扩大至 `48` 以容纳全部 11 套系统的邻年预取。

## 2026-11-28 土卫八 SAT441（NAIF 608）

将土卫八由固定平均椭圆升级为 NASA/JPL `SAT441` 原始 Chebyshev 多项式年份包（与既有土卫二 `602`、泰坦 `606` 同属 `saturn` 系统包，覆盖 1900—2100 共 201 年，合计 27.96 MiB / `29,316,200` 字节）：

- 从 [SAT441](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/sat441.bsp) 提取 NAIF `608/6`（土卫八相对土星系统质心）并保留 `699/6`（土星中心相对系统质心），两者相减得土卫八相对土星中心 J2000 位置；土星日心平移与 IAU `PCK00011` 姿态继续独立计算。
- 土卫八 `608/6` 保留原始 9 天一段（`777600s`）、10 阶双精度（`precision: 8`，`encodingBoundKm: 0`）Chebyshev 多项式，全 `saturn` 组合包最大轨道编码上界仍为 `0.085810 km`（< 0.1 km）。
- 边界外推：`scripts/build-kepler-anchors.mjs` 使用 [DE440 GM](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/gm_de440.tpc)（`BODY608_GM = 120.5151060137642`）写入 1900-01-01 与 2101-01-01 边界状态，范围外走二体椭圆外推并标注近似。
- 独立验证：`scripts/build-iapetus-reference.py` 向 JPL Horizons 拉取 1900—2100 跨度 16 个离散 TDB 历元（含 2007-09-10 卡西尼号近掠）相对土星中心的几何状态向量，摘要存于 `solar-system/tests/iapetus-reference.json`。`jplephem 2.24` 原始切片相对 Horizons 最大位置差 `0.000132 km`；浏览器已发布年份包相对 Horizons 最大位置差 `0.000129 km`、最大速度差 `0.0000039 km/s`。Horizons 与本包共用 `SAT441` 轨道解，因此这是独立求值/服务一致性核验，不代表轨道解相对真实天体的全部观测误差。

## 2026-11-26 海卫一 NEP098

新增海卫一 1900—2100 共 201 个年份包（31.83 MiB）。来源为 [NAIF NEP098 第 1 部分](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/nep098_part-1.bsp)，[内核说明](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/nep098_part-1.cmt)载明其 2026-07-13 版本、DE442 行星基线及 1799-12-31 至 2199-12-30 覆盖，与当前 JPL Horizons 在线服务（`nep098_merged`）采用同一轨道解（早先 2022 年的 `nep097.bsp` 相对 Horizons 在 1900—2100 存在最高约 696 km 的漂移，本轮未采用）。

- 提取 NAIF 801/8（海卫一相对海王星系统质心）和 899/8（海王星中心相对系统质心）。两者相减得到海卫一相对海王星中心的位置；海王星日心平移仍为原有 Astronomy Engine 2.1.19，未替换海王星或其它天体。IAU 姿态仍为原有 PCK00011，与轨道独立。
- 保留原始 12 小时一段（主步长 2 天、4 分段）、海卫一 15 阶及海王星中心 Chebyshev 系数，无重新拟合。按原记录切分成每年文件，前后各留一天。32 位编码的全区间最大保守上界为 0.021502 km（21.5 m）；源切片 SHA-256 及每年包大小、哈希与编码界见 `manifest.json`。
- 重建：`scripts/build-ephemeris.py --system neptune --merge`；随后 `npx tsx scripts/build-triton-anchors.mjs`（仅追加海卫一边界锚点，保留其余天体既有锚点）。
- 独立验证：`scripts/build-triton-reference.py` 向 JPL Horizons 服务拉取 1900—2100 跨度 16 个离散 TDB 历元（含 1989-08-25 旅行者 2 号飞掠、J2000 与起止边界）相对海王星中心的几何状态向量（原始请求/响应留存在忽略提交的 `data/triton-audit/`，摘要存于 `solar-system/tests/triton-reference.json`）。`jplephem 2.24` 解算原始 SPK 切片相对 Horizons 最大位置差 0.000177 km（0.18 m）；已发布 Float32 年份包相对 Horizons 最大位置差 0.015995 km（16.0 m）。Horizons 与本包采用同一 `NEP098` 轨道解，因此这是独立求值/服务核验，不代表轨道解相对真实天体的全部观测不确定度。

## 2026-09-26 火卫一 MAR099

新增火卫一 1900—2100 共 201 个年份包（81.24 MiB）。来源为 [NAIF MAR099](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/mar099.bsp)，[内核说明](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/mar099.cmt)载明其 2025-06-02 版本及 1600—2600 覆盖；较小的 mar099s 仅覆盖 1995—2050，不能替代这批包。

- 提取 NAIF 401/4（火卫一相对火星系统质心）和 499/4（火星中心相对系统质心）。两者相减得到火卫一相对火星中心的位置；主星日心平移仍为原有 Astronomy Engine 2.1.19 火星状态，未替换火星或其它天体。IAU 姿态仍为原有 PCK00011，与轨道独立。
- 原始 6 小时一段、火卫一 15 阶及火星中心 7 阶 Chebyshev 系数直接保留，无稀疏插值、重新拟合轨道或谷神星的 32 天重表达。按原记录切分成每年文件，前后各留一天。32 位编码的全区间最大界为 0.906528 米，499/4 的界小于 2e-8 米。源内核说明的 2 米插值界与本项目编码误差是两项量，也都不是轨道解相对真实天体的总误差。
- 重建：scripts/build-ephemeris.py --system phobos --merge；随后 npx tsx scripts/build-phobos-anchors.mjs。仅合并本系统，不重建其它年包或边界轨道。原始记录切片 SHA256 为 3f09e36788beec0af878d7163fbd6e65ba9d8ed6f28ca1bbf91fa9702af2ecd5；每年大小、哈希和编码界见 manifest.json。HTTP 范围缓存及原始双精度切片留在忽略的 data/jpl/。
- scripts/prepare-phobos-reference.mjs 和 scripts/build-phobos-reference.py 生成独立 CSPICE 解算参考。原始双精度记录仅重包实际段覆盖边界，修正 jplephem 切片描述符把 1989 年前后两段都写成同一大区间的限制，系数不变。854 历元跨全部 201 年，发布包相对 CSPICE 最大位置差 0.646923 米；150 个候选地平投影最大方向差 0.000073465 角分、角直径差 0.005605 角秒。另取 Horizons 12 个历元，发布包最大差 0.568539 米，CSPICE 与 Horizons 最大差 0.087277 米（含查询 JD 小数的时间舍入）。Horizons 与 CSPICE 都使用 MAR099，因此是独立求值/服务验证，不能宣传成独立轨道观测解。
- 速度沿用共享层 ±1 秒差分，样本最大差 0.276639 米/秒；只用于轨道导线和范围外锚点，天空位置直接解算原始多项式。1900—2100 外采用最近边界二体外推并标注近似；缺失范围内年份时隐藏/阻止依赖观察，不退回平均椭圆。
- 本轮没有新增落点：三条候选只读数值报告在 outputs/landing-candidates/phobos-20260926.md，十九个已登记落点及其 749 个参考样本不变。

状态：已接入十九个地表观景点并通过编码、姿态和独立地平天空数值验证；总览与地表已读取同一物理帧，全部科学及发布验收仍在进行。年份加载/失败重试及范围外二体外推由共享物理层提供，详见 [地表计算](../surface/README.md)。

| 系统 | JPL 原始来源 | 保留的 NAIF 目标 | 用途 |
| --- | --- | --- | --- |
| 土星 | [SAT441](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/sat441.bsp) | 602、606、608、699，相对6 | 土卫二、泰坦、土卫八相对土星中心的位置 |
| 天王星 | [URA184 第3部分](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/ura184_part-3.bsp) | 705、799，相对7 | 米兰达相对天王星的位置 |
| 海王星 | [NEP098 第1部分](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/nep098_part-1.bsp) | 801、899，相对8 | 海卫一相对海王星中心的位置 |
| 冥王星 | [PLU060](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/plu060.bsp) | 9、10相对0；901、999相对9 | 冥王星系统相对太阳、冥王星与卡戎相对系统质心的位置 |
| 谷神星 | [Horizons 生成的 SPK](https://ssd-api.jpl.nasa.gov/doc/horizons.html)（`EPHEM_TYPE=SPK`，目标 1 Ceres） | 20000001 相对 10 | 谷神星相对太阳的位置 |
| 火卫一 | [MAR099](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/mar099.bsp) | 401、499，相对 4 | 两者相减，得到相对火星中心的位置 |

除谷神星外，其余五个系统均保留原始 J2000 赤道坐标、公里单位、TDB 秒及原生 Chebyshev 多项式阶数和时间段，没有从少量位置点重新拟合。谷神星不同：它没有覆盖 1900—2100 的现行 NAIF 原始多项式内核（`ceres_1900_2100.bsp` 已归档、止于 2100-01-01，且早于黎明号的轨道解），Horizons 能生成的 SPK 又是 MDA 记录（数据类型 1 与 21），本项目与 jplephem 的解算器都不读。因此它是**换一种表示**而非重新拟合轨道：由 CSPICE 在源文件上密集采样，再按与 NAIF 小行星星历相同的 32 天窗口、19 阶 Chebyshev 重新表达，逐窗记录源残差（最大 0.000063 公里）。数据说明与适用范围见各源同目录 `.cmt` 及 [NAIF 汇总](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/aa_summaries.txt)。年份按民用日历请求，文件两端多保留一天以覆盖时标偏移和边界计算。

1900—2100（包含完整2100年），每系统每年一个二进制包，共 1,206 包，合计约 167.78 MiB（土星 27.96、天王星 15.36、海王星 31.83、冥王星 10.18、谷神星 1.21、火卫一 81.24 MiB）；每次仅需加载当前系统与年份，并缓存、预取邻年。原始内核的所需段通过经验证的 HTTP Range 提取，私有缓存保留在忽略提交的 `data/jpl/`。`manifest.json` 记录源URL、提取文件SHA-256、每年包SHA-256、字节数及每个源段的编码误差界，谷神星条目另记 Horizons 查询与响应摘要。

重建：卫星系统用 `scripts/build-ephemeris.py --download-only` 配合 `scripts/build-ephemeris.py`（单系统追加用 `--system <name> --merge`）；谷神星用 `scripts/build-small-body-ephemeris.py --refresh`，两者都只写年份包与清单，不调用浏览器。

## 精度界限

只量化误差满足保守上界小于0.1公里的源段使用32位浮点数，其余保留64位。由每个原始多项式系数的量化差求和，并使用 `|Tₙ(x)| ≤ 1`，计算全时间段的误差上界；位置相加/相减时累加各段上界。当前单段最大界约 0.0858 公里，组合位置的编码误差小于1公里。谷神星的源多项式系数按同一界判断后需保留64位（界约23.7公里，远超阈值），故该系统的年份包为双精度；表格中各系统仍按段分别记录实际精度。

浏览器所用的 JavaScript 解算器在全部 1,206 包、10,255 个历史/未来/年份边界/非中点时刻，与参考解算结果对照，最大差 `0.066720 km`（另对土卫八 16 个 Horizons TDB 历元最大位置差 `0.000129 km`、海卫一 16 个 Horizons TDB 历元最大位置差 `0.015995 km`）。对土星、天王星、海王星、冥王星和火卫一参考实现是 jplephem 对原始 SPK 的记录解算；对谷神星是 CSPICE 对 Horizons 源 SPK 的采样值。这是**编码与解算误差**，不是对 JPL 轨道解绝对精度作1公里承诺，也不包括时间转换、卫星姿态、地形或地球观测资料的不确定性。

卫星姿态独立取自 [NAIF PCK00011](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc)，提取所有适用极轴、零经线和周期项；代码未用主星方向强制设置姿态。34个适用卫星及小天体、170组姿态矩阵与 CSPICE 独立输出对照。月球及主要行星继续保留 Astronomy Engine 模型；尚未额外加入非刚体物理天平动。

1972年前以UT近似民用日期，经Astronomy Engine的ΔT模型获得TT；1972年后使用 [NAIF 闰秒表](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/lsk/naif0012.tls) 转TT，未来未知闰秒沿用最后已知值。TT至TDB使用NAIF的周期项。地球自转的UT1以UTC近似。历史/未来时间不能据此用于精密事件预报。

## 重建

`scripts/build-ephemeris.py` 使用 numpy、requests、jplephem 2.24；`scripts/build-iau.py` 另需 spiceypy 8.2.0（CSPICE N0067）。安装在忽略提交的专用环境 `data/ephemeris-tools/`，不修改浏览器依赖。两个脚本不会使用本机云服务凭据。

执行两个构建脚本，再运行 `npx tsx --test solar-system/tests/ephemeris.test.js solar-system/tests/orientation.test.js`。基础星历文件随站发布，运行时不调用JPL网络服务。

二进制格式：8字节 `ATLEPH01`，两个小端uint32分别为JSON头长度和数据长度；头部UTF-8并补齐8字节，数据为按记录/XYZ/升幂排列的Chebyshev系数。头部保留每段起点、间隔、阶数、数量、32/64位精度与字节偏移。损坏、错误年份和缺失数据必须作为加载失败处理。


## 总览与地表共用

总览和九个落点读取同一个日期及缓存版本的物理帧。总览的放大半径和各轨道距离缩放只存在于显示变换；不会影响地表角直径或入射阳光方向。必要年份尚未加载时对应天体隐藏，相关观景暂停推进时间并提供重试，不能先用圆轨道填充再冒充完整星历。

地球姿态采用 Greenwich apparent sidereal time（Astronomy Engine `SiderealTime`）及 `Rotation_EQD_EQJ`，与主要行星的通用 IAU 经线计算分开。地球 `RotationAxis` 的特殊旋转角原点不能直接当作其报告极轴的 IAU 结点经线角；UT1=UTC 和未采用极移的限制仍适用。日照是几何光线，不加入光行时、像差、折射或精密辐射传输。
