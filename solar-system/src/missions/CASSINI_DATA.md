# 卡西尼 E-21 · 数据和显示约定

2015-10-28 **15:19:42.000–15:25:42.000 UTC**。仅该次真实飞越前后各约三分钟；进入场景时再载入 8,310 字节的 `cassini-data.json`（压缩前）。不需要联网查星历、加载完整 SPK 或安装浏览器插件。显示模型不是卡西尼相机影像，喷流、姿态、羽流亮度及提亮均不代表测量。实际南极处于冬夜，参见 [NASA/JPL-Caltech/Space Science Institute 接近照片](https://science.nasa.gov/resource/approaching-enceladus-2/) 和 [E-21 任务回顾](https://www.jpl.nasa.gov/news/deepest-ever-dive-through-enceladus-plume-completed/)。

## 轨迹与照明

- NASA/JPL SSD、Cassini Navigation、NAIF，PDS `CO-S/J/E/V-SPICE-6-V1.0`。选用[任务结束后统一重建的 200128RU_SCPSE_15279_15310.bsp](https://naif.jpl.nasa.gov/pub/naif/pds/data/co-s_j_e_v-spice-6-v1.0/cosp_1000/data/spk/200128RU_SCPSE_15279_15310.lbl)，不是发射前计划。用同一解求飞船、土星、太阳相对土卫二的几何状态。按 [2015 年元内核](https://naif.jpl.nasa.gov/pub/naif/pds/data/co-s_j_e_v-spice-6-v1.0/cosp_1000/extras/mk/cas_2015_v10.tm)的顺序先装入 pck00010.tpc，后装入 [SSD 土卫二专用 PCK v2](https://naif.jpl.nasa.gov/pub/naif/pds/data/co-s_j_e_v-spice-6-v1.0/cosp_1000/data/pck/enceladus_ssd_250728_v2.tpc)。本项目只发布派生的短窗数值，不再分发内核或 Toolkit；[NAIF 使用说明](https://naif.jpl.nasa.gov/naif/rules.html)。
- `spkezr(-82 / 699 / 10, ET, IAU_ENCELADUS, NONE, 602)`，土卫二质心为原点，+X 本初子午线、+Y 东经 90°、+Z 北极。UTC 用 naif0012.tls 转 ET，窗口内没有闰秒。未做光时或像差改正，也不是地球观测到的时间。每行位置 km、旋转系导数 km/s；飞船另附质心间 **J2000 惯性相对速率**（不取旋转系导数的模）。飞船每 6 s、天体每 60 s 一个节点，用三次 Hermite 插值；速率单独线性内插。中点太阳的球心纬度约 +25.42°。
- 高度为飞船到三轴参考椭球（256.21、251.39、248.63 km）的**最近距离**，非减去平均半径，非真实凹凸地表净空。用 CSPICE `nearpt` 求极小点，约 15:22:41.541 UTC，48.734 km、距质心 297.406 km、惯性相对速率 8.49045 km/s。距质心最小约晚 55 ms。小数位供实现复核，不表示观测精度。浏览器同样解椭球法向距离，不沿半径估算。

## 仪器数据

Waite 等（2018），[Cassini INMS L1A，DOI 10.17189/1519605](https://doi.org/10.17189/1519605)，NASA PDS PPI，产品 [201530115_L1A_06](https://pds-ppi.igpp.ucla.edu/data/CO-S-INMS-3-L1A-U-V1.0/DATA/SATURN/2015/274_304_OCT/301/201530115_L1A_06.LBL)，[列定义](https://pds-ppi.igpp.ucla.edu/data/CO-S-INMS-3-L1A-U-V1.0/DATA/SATURN/2015/274_304_OCT/301/L1A_STRUCT_06.FMT)。

- CSV 字节闭区间 17900000–23900000 在两侧均留余量，丢弃截断行。按 UTTIME（UTC 午夜以来的毫秒数）与 SCLK 事件时间交叉核对。**不用**旧版 L1A 辅助字段 TIME_CA、ALT_T 或姿态拼接新版轨迹，二者使用不同内核。
- 仅选 ENCELADUS、闭源中性 CSN、m/z 18、表组 233-1、闭源主灯丝 High-EV、COADD_CNT=1。低灵敏度 C2COUNTS 是**一次积分的原始计数**，不是每秒计数率、特定物质浓度、生命迹象或喷口定位。121 个离散点含真实零值，采样不连续（最长相邻间隔约 5.83 s）；未采样时不补零、不内插、不认定观测极值就是物理峰值。不同扫描表和指向仍可能改变响应，版本 06 的 DATA_RELIABILITY 并未实现，不能将其零值当作质控合格。

## 复现

从仓库根目录，在独立 Python 3.12 环境中安装 `spiceypy==8.0.0`（CSPICE N0067，自带 NumPy 依赖）。指定项目目录外的可写缓存，首轮约下载 15.5 MB，后续离线核对。所有文件及局部字节的来源和 SHA-256 见 [构建脚本](../../../scripts/build-cassini-data.py)。

```sh
python scripts/build-cassini-data.py --cache <外部缓存目录> --check
node --test solar-system/tests/cassini-data.test.js
```

去掉 `--check` 才会更新数据包。分发前另将 JS 在每 0.25 s（含端点）、121 个采样时刻和最低点的 1,563 次输出与上述 CSPICE 直接求值对照。最大差：位置 0.0000011 km、旋转系速度 0.00000038 km/s、高度 0.00000070 km、惯性速率 0.0000098 km/s、太阳位置 0.013 km、土星位置 0.0000022 km。这仅衡量表示与求值误差，不代表任务轨道重建本身的精度。
