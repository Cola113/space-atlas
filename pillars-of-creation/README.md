# 创生之柱（M16）与 TRAPPIST-1 观测站

本观测站是星际图鉴的第五个独立深空场景，包含两项并列观测目的地：

## 1. 创生之柱（M16 / NGC 6611）

- **官方影像来源**：
  - 哈勃 WFC3 可见光：`heic1501a`（NASA, ESA/Hubble & Hubble Heritage Team, CC BY 4.0）
  - 韦布 JWST NIRCam 近红外：`weic2216b`（NASA, ESA, CSA, STScI, CC BY 4.0）
  - 韦布 JWST MIRI 中红外（7.7–15 μm）：`weic2218a`（NASA, ESA, CSA, STScI, CC BY 4.0）
- **离线高精度配准**：通过 `scripts/build-pillars-assets.py` 基于 19 颗真实共视恒星质心刚性配准至 `2048×2048` 网格（`RMS = 0.488 px`，最大残差 `1.197 px`，100% 共同覆盖，对应约 `2.28′ ≈ 4.3 光年` 视场）。完整哈希与仿射矩阵记录于 `public/pillars-of-creation/source.json`。
- **三维尘柱视差穿行**：利用可见光消光与近红外穿透对比度生成的 `dust-field.webp` 驱动 WebGL 2 浮雕视差重建，属于数据启发的体积艺术重建，并非实测三维断层扫描。

## 2. TRAPPIST-1 七行星系外行星系统

- **物理参数来源**：Agol et al. (2021), *The Planetary Science Journal* 2, 1（NASA Exoplanet Archive，距地球 40.66 光年，M8V 超冷红矮星及 7 颗紧密轨道共振岩质行星 `b–h`）。
- **视图模式**：共振轨道总览（含保守/乐观宜居带与水星轨道对比）、1:1 尺寸对照（含地球、月球及主星边缘）、以及基于真实视直径几何的 `TRAPPIST-1e` 潮汐锁定晨昏带艺术天空模拟。
