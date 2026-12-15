import * as THREE from "three";
import { createSolarProminences } from "./solar-prominences.js";
import simplexSource from "glsl-noise/simplex/3d.glsl?raw";
import { additionalBodies } from "./additional-bodies.js";
import { solarEruptionAxis, volcanicAxis, icePlumeAxis, tritonPlumeAxis, plumeViewDirection, uvDirection, geographicUv } from './feature-anchors.js';
import { OCCATOR, EUROPA_PLUME, candidatePlumeStage, createVolatileScatter, occatorHazeStrength } from './volatile-activity.js';
import { physicalData } from './physical-scale.js';
import { createOverviewRingOpticalDepth, RING_INNER, RING_OUTER, RING_SURGE_SCALE_RAD } from './ring-optics.js';
import { EARTH_NIGHT_GLSL } from './earth-night.js';
import { EARTH_CLOUD_GLSL, EARTH_STORM_UV } from './earth-clouds.js';
import { RING_PHOTOMETRY_GLSL, RING_DISPLAY_LEVEL } from './ring-photometry.js';
import { createRingDisplayUniforms, RING_DISPLAY_GLSL } from './ring-display.js';
import { createMarsPolarUniforms, updateMarsPolarUniforms, patchMarsPolar } from './mars-polar.js';
import {
  MARS_DUST_STORM_DURATION,
  createMarsAtmosphereUniforms,
  updateMarsAtmosphereSeasonUniforms,
  patchMarsSurfaceAtmosphere,
  createMarsAtmosphereShell,
  marsDustStormOrigin,
  marsDustStormUv,
  marsDustStormAnchor,
} from './mars-atmosphere.js';
import {
  createSurfaceAerialUniforms,
  patchPlanetarySurfaceAtmosphere,
} from './planetary-atmosphere.js';
import { createGanymedeAurora, ganymedeAuroraAnchor } from './ganymede-aurora.js';
import { createEarthAurora, earthAuroraAnchor } from './earth-aurora.js';
import { overviewRingSystems as ringSystems, overviewRingSystemFor as ringSystemFor } from './ring-overview.js';
import { createSaturnWeatherUniforms, patchSaturnWeather, saturnStormUv, SATURN_STORM_DURATION } from './saturn-weather.js';
import { createVenusWeatherUniforms, patchVenusWeather, VENUS_WAVE_DURATION } from './venus-weather.js';
import { createNeptuneWeatherUniforms, patchNeptuneWeather, neptuneVortexOrigin, neptuneVortexUv, NEPTUNE_VORTEX_DURATION } from './neptune-weather.js';
import { createJupiterWeatherUniforms, patchJupiterWeather, JUPITER_STORM_DURATION } from './jupiter-weather.js';
import { createUranusWeatherUniforms, patchUranusWeather, uranusStormOrigin, uranusStormUv, URANUS_STORM_DURATION } from './uranus-weather.js';
import { shapeSurfacePoint, shapeSurfaceNormal } from './body-geometry.js';
import { saturnShadowFunctions, saturnDirectLighting } from './saturn-ring-lighting.js';
import { MOON_TRANSIT_GLSL, moonTransitDirectLighting } from './moon-transits.js';
import {
  SOLAR_SUNSPOT_GLSL,
  createSolarSunspotUniforms,
  updateSolarSunspotUniforms,
  primarySunspotAnchor,
  schematicSolarCycleActivity,
} from './solar-sunspots.js';
import { SOLAR_OPTICS_GLSL } from './solar-optics.js';
import { createSolarEruptionLoop } from './solar-corona.js';
export { saturnShadowFunctions, saturnDirectLighting };

const simplex = simplexSource.replace("#pragma glslify: export(snoise)", "");
const TAU = Math.PI * 2;
const FLOW_PERIOD = 24;

export const activityProfiles = {
  sun: {
    title: "光球对流、黑子与差动自转",
    text: "细密的光球持续变化，太阳黑子群按纬度差动自转（赤道约 24.5 天、30° 纬约 25.7 天），日珥沿磁场拱起，耀斑与物质喷发间歇发生。差动自转取自 Snodgrass & Ulrich (1990) 经验公式，临边昏暗取自连续谱二次模型，黑子位置、日冕形态与 11 年活动周为程序示意，非实时观测或 MHD 模拟。",
    trigger: "模拟喷发",
    idle: "光球对流与黑子",
    active: "耀斑与物质喷发",
    duration: 13,
    interval: 34,
  },
  mercury: {
    illumination: true,
    title: "晨昏线与地形明暗",
    text: "日照缓慢掠过古老陨坑，改变坑壁与平原的明暗。短时间内，岩石地表保持稳定。",
    trigger: "观测晨昏线",
    idle: "日照推移",
    active: "晨昏线观测",
    duration: 12,
    interval: 42,
  },
  venus: {
    title: "超级自转、行星云波与极区环流",
    text: "金星高空浓云以约 4 天一圈的高速超级自转，低纬展开特征性的行星尺度 Y 形波动，两极环绕冷领与极区涡旋。高地山岳上空可见驻留重力波示意。关闭云层后可见稳定的雷达地表。演示频率与速度经过加速，非真实气象周期或当前天气。",
    trigger: "增强云流",
    idle: "超级自转与云流",
    active: "云流与波系增强",
    automatic: true,
    duration: VENUS_WAVE_DURATION,
    interval: 38,
  },
  earth: {
    title: "云层演变、雷暴与地磁极光",
    text: "低纬云带向西、中纬云带向东漂移，厚云投下更深的阴影。夜侧可见城市灯光，以及围绕 IGRF 地磁两极、偏向磁午夜的氧绿与高空氧红极光卵。云流、雷暴与极光亚暴为程序示意，不代表实时天气或 Kp 预报。",
    trigger: "模拟雷暴",
    idle: "云层与极光卵",
    active: "旋涡雷暴与极光亚暴",
    duration: 16,
    interval: 35,
  },
  mars: {
    title: "稀薄大气、水冰云与区域沙尘暴",
    text: "稀薄大气在临边呈现下暖橙、上冷蓝的双色散射，晨昏线泛起微弱青蓝薄雾；随火星太阳黄经 L_s 呈现远日点水冰云带、塔尔西斯与奥林帕斯山地形尾迹云及冬季极地云罩，并间歇在赫拉斯盆地、水手号峡谷与索利斯高原廊道扬起区域沙尘暴。季节窗口依据真实 L_s，云纹、风暴时刻与大气高度比例为程序示意。",
    trigger: "模拟沙尘暴",
    idle: "大气薄雾与季节云系",
    active: "区域沙尘暴演变",
    automatic: true,
    duration: MARS_DUST_STORM_DURATION,
    interval: 42,
  },
  jupiter: {
    title: "差速云带、极区气旋与浅层闪电",
    text: "赤道急流和中纬风带向高纬湍流过渡。大红斑拖出翻涌的尾迹，两极的气旋则各自卷动，维持北极八边形和南极五边形的排布。夜侧偶发含水氨云浅层闪电。彗星也会随机撞入大气，羽流升起又落回，留下随木星转动的暗斑。活动频率、速度和碎片大小为演示，不是天气实况或撞击预报。",
    trigger: "增强风暴",
    idle: "云带与极区气旋",
    active: "风暴与闪电增强",
    duration: JUPITER_STORM_DURATION,
    interval: 37,
  },
  saturn: {
    title: "薄霾、急流与极地涡旋",
    text: "淡金色薄霾下，云带差速流动，北极云纹沿六边形急流卷动。白色风暴会自动间歇出现，也可手动触发，云团扩张并拖出长尾。演示频率与速度经过加速，非真实发生周期或当前天气。",
    trigger: "模拟白色风暴",
    idle: "云带与极地环流",
    active: "白色风暴演变",
    automatic: true,
    duration: SATURN_STORM_DURATION,
    interval: 43,
  },
  uranus: {
    title: "季节性极冠霾与离散甲烷亮斑",
    text: "受 97.8° 自转轴倾角驱动，向阳半球极区随真实日下点纬度形成淡青白色光化学极冠霾与微弱极涡核心；低对比度风带内会间歇冒出明亮的离散甲烷对流风暴斑并被中纬顺行急流向东拉长。亮斑位置与发生时刻为程序示意，非实时气象预报。",
    trigger: "模拟亮斑风暴",
    idle: "季节极冠与云流",
    active: "甲烷亮风暴演变",
    automatic: true,
    duration: URANUS_STORM_DURATION,
    interval: 44,
  },
  neptune: {
    title: "高速风带与暗斑涡旋",
    text: "太阳系最快的大气风场：赤道云带逆着自转向西奔流，中高纬急流反向向东，亮云条纹显出差速。新暗斑会在不同半球生成——伴生的高空甲烷冰卷云先于暗斑出现，暗斑西移、偏向赤道并消散后卷云仍短暂残留，南纬 42° 附近的“Scooter”亮云跑得比暗斑更快。贴图中的大暗斑为旅行者 2 号影像的示意重现；演示频率与速度经过加速，非实时观测或当前天气。",
    trigger: "模拟新暗斑",
    idle: "差速云流",
    active: "暗斑涡旋演变",
    duration: NEPTUNE_VORTEX_DURATION,
    interval: 41,
  },
  ...Object.fromEntries(
    additionalBodies.map((body) => [
      body.id,
      {
        title: body.feature,
        text: body.featureText,
        trigger: "观测晨昏线",
        idle: "日照与地形",
        active: "晨昏线观测",
        illumination: true,
        duration: 12,
        interval: 42,
      },
    ]),
  ),
  io: {
    title: "火山热点与喷发物",
    text: "局部熔岩热点明暗变化，喷发物拱起后向周围散落。位置、强度与时间均为现象示意。",
    trigger: "模拟火山",
    idle: "火山热点",
    active: "火山喷发",
    duration: 17,
    interval: 38,
  },
  ceres: {
    title: OCCATOR.title, text: OCCATOR.text, trigger: "观测奥卡托亮斑",
    idle: "局部日照与雾霭示意", active: "奥卡托亮斑", illumination: true, duration: 12, interval: 42,
  },
  europa: {
    title: EUROPA_PLUME.title, text: EUROPA_PLUME.text, trigger: "演示候选羽流",
    idle: "候选羽流 · 尚未确认", active: "候选羽流演示中", automatic: false, duration: 18, interval: 42,
  },
  enceladus: {
    title: "南极裂缝与冰粒喷流",
    text: "冰粒从南极附近向外喷出，形成逐渐扩散的羽流。喷流规模和亮度为演示效果。",
    trigger: "观测喷流",
    idle: "南极冰粒喷流",
    active: "喷流增强",
    duration: 18,
    interval: 40,
  },
  ganymede: {
    title: "极光卵与磁层耦合",
    text: "木卫三是太阳系唯一拥有自身内禀磁场的卫星。南北中高纬（约 40°–52°）各悬有一圈倾斜的三维极光幕，随木星 9.925 小时 System III 磁层周期摇摆并明暗起伏；亮弧与蓝青/高空淡紫红氧辉为科普展示增强。",
    trigger: "观测极光",
    idle: "极光卵",
    active: "极光增强",
    duration: 18,
    interval: 40,
  },
  triton: {
    title: "南极氮气喷流",
    text: "氮气从南极附近喷出约 8 km 高，随气流横向弯曲。旅行者 2 号 1989 年观测到这些喷流，本项目按同一机制重建，位置与强度为示意，不表示当前正在喷发。",
    trigger: "观测喷流",
    idle: "南极氮气喷流",
    active: "喷流增强",
    duration: 20,
    interval: 44,
  },
  titan: {
    title: "雾霾与高层大气",
    text: "橙色雾霾缓慢流动，高空云纹逐渐聚散。当前展示雾霾外观示意，地表被大气遮挡。",
    trigger: "增强云流",
    idle: "高空雾霾",
    active: "云纹聚散",
    duration: 18,
    interval: 43,
  },
};

const activityBaseUniforms = /* glsl */ `
  uniform float uActivityTime;
  uniform float uActivityEnabled;
  uniform float uActivityDetail;
  uniform float uActivityEvent;
  uniform float uActivityProgress;
`;

const flowUniforms = /* glsl */ `
  uniform float uFlowPhase;
  uniform vec3 uWeatherOffset;
`;

const sampleGlobeGlsl = /* glsl */ `
  vec4 sampleGlobe(sampler2D image, vec2 uv) {
    // Keep longitude continuous for filtering; the sampler handles wrapping.
    uv.y = clamp(uv.y, .002, .998);
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    // Sun-projected cloud coordinates can cross atan's longitude seam.
    dx.x -= floor(dx.x + .5);
    dy.x -= floor(dy.x + .5);
    return textureGrad(image, uv, dx, dy);
  }
`;

const flowCycleGlsl = /* glsl */ `
  vec3 flowCycle(float offset) {
    // The resetting sample has zero weight and zero weight derivative.
    float phase = fract(uFlowPhase + offset);
    return vec3((vec2(phase, fract(phase + .5)) - .5) * ${FLOW_PERIOD.toFixed(1)},
      .5 - .5 * cos(phase * 6.2831853));
  }
`;

const vortexUvGlsl = /* glsl */ `
  vec2 vortexUv(vec2 p, vec2 center, vec2 size, float angle) {
    vec2 d = p - center;
    d.x = fract(d.x + .5) - .5;
    vec2 q = d / size;
    float r = length(q);
    float a = angle * (1.0 - smoothstep(.3, 1.6, r));
    q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
    return p + q * size - d;
  }
`;

const weatherNoiseGlsl = /* glsl */ `
  float weatherNoise(vec3 p) {
    return .64 * snoise(p) + .27 * snoise(p * 2.03 + 7.1)
      + .09 * snoise(p * 4.07 - 2.3);
  }
`;

const earthNightBlockGlsl = /* glsl */ `
  ${EARTH_NIGHT_GLSL}
  uniform sampler2D uNightTexture;
  uniform float uNightEnabled;
`;


const ringShadowUniformsGlsl = /* glsl */ `
  uniform sampler2D uRingOpticalDepth;
  uniform vec2 uRingSpan;
  uniform float uShadowEnabled;
  // Polar/equatorial semi-axis ratio, 1 for a round body. Shadows and occlusions here
  // are measured in units of the equatorial radius, which is the unit the globe and the
  // ring geometry are both built in, so the scene's own radius scale never enters.
  uniform float uBodyPolarRatio;
  uniform float uSunAngularRadius;
`;

const ringPhotometryBlockGlsl = /* glsl */ `
  uniform vec3 uRingSun;
  uniform sampler2D uRingScattering;
  uniform float uRingScatteringRow;
  uniform float uRingScatteringRows;
  uniform vec3 uRingCamera;
  uniform vec4 uKeelerDisplayGap;
  uniform float uRingPhaseG;
  uniform float uRingSurgeScale;
  ${RING_PHOTOMETRY_GLSL}
`;

function fragmentHeaderFor(key) {
  const isSun = key === "sun";
  const isEarthSurface = key === "earth-surface";
  const isEarthClouds = key === "earth-clouds";
  const isEarth = isEarthSurface || isEarthClouds;
  const isRingSurface = key === "ring-surface";
  const isSaturnShadow = key === "saturn" || key === "saturn-rings" || isRingSurface;
  const hasMoonTransit = key === "jupiter" || key === "saturn" || key === "neptune";
  const isTitan = key === "titan";
  const isIo = key === "io";
  const isMarsDust = key === "mars-dust";
  const needsActivityDirUv = isSun || isEarth || isTitan || isIo || isMarsDust;
  const parts = [
    needsActivityDirUv
      ? "varying vec3 vActivityDir; varying vec2 vActivityUv; varying vec3 vActivityPosition;"
      : "varying vec3 vActivityPosition;",
  ];
  if (isSun || isEarth || isTitan || isIo || isMarsDust) parts.push(activityBaseUniforms);
  if (isEarth || isTitan) parts.push(flowUniforms);
  if (isSun || isEarth || isTitan || isIo || isMarsDust) parts.push(simplex);
  if (isEarth || isTitan || isIo || isMarsDust) parts.push(weatherNoiseGlsl);
  if (isSun || isEarth || isTitan) parts.push(sampleGlobeGlsl);
  if (isEarth || isTitan) parts.push(flowCycleGlsl);
  if (isTitan) parts.push(vortexUvGlsl);
  if (isEarthSurface) parts.push(earthNightBlockGlsl);
  if (isEarth) parts.push(EARTH_CLOUD_GLSL);
  if (isSaturnShadow) parts.push(ringShadowUniformsGlsl);
  if (isRingSurface) parts.push(ringPhotometryBlockGlsl, ringSurfaceVaryings);
  if (isSaturnShadow) parts.push(saturnShadowFunctions);
  if (hasMoonTransit) parts.push(MOON_TRANSIT_GLSL);
  if (isSun) {
    parts.push(`
      varying vec3 vSolarViewNormal;
      varying vec3 vSolarViewDir;
      uniform float uSolarFilter;
      uniform vec3 uEruptionAxis;
      ${SOLAR_OPTICS_GLSL}
      ${SOLAR_SUNSPOT_GLSL}
    `);
  }
  return parts.join("\n");
}

function patchMaterial(material, key, uniforms, snippets) {
  material.onBeforeCompile = (shader) => {
    const isSun = key === "sun";
    const ringSurface = key === "ring-surface";
    const saturnShadow = key === "saturn" || key === "saturn-rings" || ringSurface;
    const needsActivityDirUv = isSun || key === "earth-surface" || key === "earth-clouds"
      || key === "titan" || key === "io" || key === "mars-dust";
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\n" +
          (needsActivityDirUv
            ? "varying vec3 vActivityDir; varying vec2 vActivityUv; varying vec3 vActivityPosition;"
            : "varying vec3 vActivityPosition;") +
          (isSun ? "\nvarying vec3 vSolarViewNormal; varying vec3 vSolarViewDir;" : "") +
          (saturnShadow ? "\nvarying mat3 vActivityViewToLocal;" : "") +
          (ringSurface ? "\nattribute vec4 aRingProfile; attribute float aRingRegion; attribute float aRingEdge; attribute float aRingHalfWidth; attribute float aRingRoom;"
            + "\nuniform float uRingPixelScale; uniform float uRingPresentation;\nvarying vec4 vRingProfile; varying float vRingRegion; varying float vRingCoverage;"
            + `\n#define RING_MIN_PIXELS ${RING_MIN_PIXELS.toFixed(1)}` : ""),
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" +
          (needsActivityDirUv
            ? "vActivityDir = normalize(position); vActivityUv = uv; vActivityPosition = position;"
            : "vActivityPosition = position;") +
          (saturnShadow ? "\nvActivityViewToLocal = transpose(mat3(modelViewMatrix));" : "") +
          (ringSurface ? /* glsl */ `
            vRingProfile = aRingProfile; vRingRegion = aRingRegion;
            {
              // Screen size of one pixel in the body's own units. projectionMatrix[1][1]
              // is 1/tan(fov/2) and uRingPixelScale is the viewport height in device
              // pixels, so the widening needs no camera uniform of its own.
              float ringBodyScale = max(length(modelMatrix[0].xyz), .000001);
              vec4 ringView = modelViewMatrix * vec4(position, 1.0);
              float ringPixel = 2.0 * max(-ringView.z, .0001)
                / (uRingPixelScale * projectionMatrix[1][1] * ringBodyScale);
              vec2 ringOutward = normalize(position.xy + vec2(.000001, 0.0));
              if (uRingPresentation > .5) {
                // Use width perpendicular to the projected ring tangent. A radial
                // world-space pixel alone collapses into speckles in an edge-on view.
                vec4 clip = projectionMatrix * ringView;
                vec4 radial = projectionMatrix * modelViewMatrix * vec4(ringOutward, 0.0, 0.0);
                vec4 tangent = projectionMatrix * modelViewMatrix * vec4(-ringOutward.y, ringOutward.x, 0.0, 0.0);
                vec2 aspect = vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.0);
                vec2 dr = (radial.xy * clip.w - clip.xy * radial.w) / (clip.w * clip.w) * aspect;
                vec2 dt = (tangent.xy * clip.w - clip.xy * tangent.w) / (clip.w * clip.w) * aspect;
                float pixelsPerRadius = abs(dr.x * dt.y - dr.y * dt.x) / max(length(dt), .000001)
                  * uRingPixelScale * .5;
                ringPixel = 1.0 / max(pixelsPerRadius, .0001);
              }
              float ringWiden = max(0.0, RING_MIN_PIXELS * ringPixel * 0.5 - aRingHalfWidth);
              // Only into the gap beside this edge. Two annuli that abut would otherwise
              // overlap once widened, and overlapping translucent strips composite to less
              // light than their sum, which dims the whole band rather than one ring.
              ringWiden = min(ringWiden, aRingRoom);
              transformed = position + vec3(ringOutward * ringWiden * aRingEdge, 0.0);
              vRingCoverage = aRingHalfWidth / (aRingHalfWidth + ringWiden);
            }
          ` : ""),
      )
      .replace(
        "#include <project_vertex>",
        isSun
          ? "#include <project_vertex>\nvSolarViewNormal = normalize(normalMatrix * normalize(position)); vSolarViewDir = normalize(-mvPosition.xyz);"
          : "#include <project_vertex>",
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>\n${fragmentHeaderFor(key)}`,
    );
    for (const [chunk, source] of Object.entries(snippets)) {
      shader.fragmentShader = shader.fragmentShader.replace(
        `#include <${chunk}>`,
        source,
      );
    }
  };
  material.customProgramCacheKey = () => `solar-activity-v2-${key}`;
  material.needsUpdate = true;
}

function gasMap(id) {
  const settings = {
    titan: {
      bands: 5,
      drift: 0.0012,
      warp: 0.002,
      center: [".22", ".65"],
      size: [".16", ".12"],
      swirl: 0.02,
      cloud: 0.07,
    },
    venus: {
      bands: 6,
      drift: 0.0038,
      warp: 0.007,
      center: [".22", ".55"],
      size: [".12", ".10"],
      swirl: 0.04,
      cloud: 0.15,
    },
    jupiter: {
      bands: 28,
      drift: 0.0014,
      warp: 0.002,
      center: [".366", ".383"],
      size: [".044", ".040"],
      swirl: 0.085,
      cloud: 0.045,
    },
    uranus: {
      bands: 14,
      drift: 0.0015,
      warp: 0.001,
      center: [".24", ".54"],
      size: [".07", ".05"],
      swirl: 0.08,
      cloud: 0.055,
    },
  }[id];
  const num = (value) => value.toFixed(5);
  return /* glsl */ `
    #ifdef USE_MAP
      vec2 flowUv = vMapUv;
      float flowAmount = uActivityEnabled * uActivityDetail;
      float poleFade = pow(max(sin(flowUv.y * 3.14159265), 0.0), 2.0);
      float latitude = flowUv.y * 3.14159265;
      float jet = sin(latitude * ${num(settings.bands)}) + .3 * sin(latitude * 47.0);
      vec2 stormCenter = vec2(${settings.center.join(",")});
      vec2 stormDelta = flowUv - stormCenter;
      stormDelta.x -= floor(stormDelta.x + .5);
      float stormDistance = length(stormDelta / vec2(${settings.size.join(",")}));
      float stormMask = 1.0 - smoothstep(.7, 1.8, stormDistance);
      float turbulence = weatherNoise(vActivityDir * vec3(4.0,32.0,4.0) + uWeatherOffset);
      vec3 cycle = flowCycle(0.0);
      vec2 wind = vec2(flowAmount * ${num(settings.drift)} * jet * poleFade * (1.0 - stormMask), 0.0);
      flowUv.y += flowAmount * ${num(settings.warp)} * turbulence * poleFade;
      float swirl = flowAmount * ${num(settings.swirl)} * (1.0 + uActivityEvent * .35);
      vec2 uvA = vortexUv(flowUv + wind * cycle.x, stormCenter,
        vec2(${settings.size.join(",")}), cycle.x * swirl);
      vec2 uvB = vortexUv(flowUv + wind * cycle.y, stormCenter,
        vec2(${settings.size.join(",")}), cycle.y * swirl);
      vec4 gasColor = mix(sampleGlobe(map, uvB), sampleGlobe(map, uvA), cycle.z);
      float movingCloud = smoothstep(-.10, .60, turbulence);
      gasColor.rgb += vec3(${num(settings.cloud)}) * flowAmount * movingCloud
        * (.25 + uActivityEvent * .75) * (.24 + stormMask * .76);
      diffuseColor *= gasColor;
    #endif
  `;
}

function attachSolarSurface(record) {
  record.sunspots = createSolarSunspotUniforms();
  Object.assign(record.uniforms, record.sunspots);
  patchMaterial(record.body.mesh.material, "sun", record.uniforms, {
    map_fragment: /* glsl */ `
      #ifdef USE_MAP
        float a = uActivityEnabled * (.25 + .75 * uActivityDetail);
        float mu = clamp(dot(normalize(vSolarViewNormal), normalize(vSolarViewDir)), 0.0, 1.0);
        vec3 p = vActivityDir * 52.0;
        float boil = snoise(p + vec3(uActivityTime * .20, 0.0, uActivityTime * .11));
        float fine = snoise(p * 3.1 + vec3(0.0, uActivityTime * .38, uActivityTime * .15));
        // Differential shear of photospheric granulation relative to the Carrington frame.
        float solarDrift = solarDiffDriftTurnsPerDay(clamp(vActivityDir.y, -1.0, 1.0));
        float solarPhase = fract(uSolarDays / 18.0);
        vec2 solarAges = (vec2(solarPhase, fract(solarPhase + .5)) - .5) * 18.0;
        float solarBlend = .5 - .5 * cos(solarPhase * 6.2831853);
        // Pole-faded micro convective UV jitter preserves crisp SDO/HMI 4K granulation even at max zoom.
        float poleFade = pow(max(sin(vMapUv.y * 3.14159265), 0.0), 1.5);
        vec2 jitterUv = a * vec2(boil, fine) * .00042 * poleFade;
        vec2 shearA = vec2(-solarDrift * solarAges.x * uActivityEnabled, 0.0);
        vec2 shearB = vec2(-solarDrift * solarAges.y * uActivityEnabled, 0.0);
        vec4 solarSample = mix(
          sampleGlobe(map, vMapUv + jitterUv + shearB),
          sampleGlobe(map, vMapUv + jitterUv + shearA),
          solarBlend
        );
        // Keep SDO/HMI 4K granulation sharp with gentle high-frequency convective shimmer.
        vec3 baseMap = solarSample.rgb * (1.0 + a * (boil * .075 + fine * .055));
        float gran = clamp(dot(baseMap, vec3(0.28, 0.62, 0.10)) / 0.38, 0.25, 2.2);

        // Visible-continuum photosphere: incandescent golden-white core + physical RGB limb darkening.
        vec3 limb = solarLimbDarkening(mu);
        vec3 contRad = (baseMap * vec3(1.18, 1.42, 1.65)
          + vec3(0.16, 0.14, 0.038) * pow(mu, 0.85) * gran) * limb;

        float spotDark = 0.0;
        float faculae = 0.0;
        if (uActivityEnabled > .5) {
          vec2 activeRegion = evaluateSolarActiveRegions(vActivityDir);
          spotDark = activeRegion.x;
          faculae = activeRegion.y;
          // Cooler umbra (~3,800 K vs 5,772 K) shifts to deep warm ember-brown;
          // photospheric faculae brighten primarily toward the solar limb (flux-tube wall effect).
          vec3 umbraTint = vec3(1.0, .36, .08);
          contRad = mix(contRad, contRad * umbraTint * .055, spotDark);
          float facLimb = 0.16 + 0.84 * smoothstep(0.92, 0.22, mu);
          float facGain = faculae * facLimb;
          contRad *= 1.0 + facGain * 0.48;
          contRad += vec3(0.30, 0.22, 0.045) * facGain * (0.55 + 0.45 * limb.r);
        }

        // Paired two-ribbon magnetic flare anchored to the active eruption axis.
        float flareStrength = 0.0;
        if (uActivityEvent > 0.002 && uActivityEnabled > 0.5) {
          vec3 eAxis = normalize(uEruptionAxis);
          float cosF = dot(vActivityDir, eAxis);
          if (cosF > 0.92) {
            vec3 eNorth = normalize(vec3(0.0, 1.0, 0.0) - eAxis * eAxis.y);
            vec3 eEast = normalize(cross(eNorth, eAxis));
            vec3 eOff = vActivityDir - eAxis;
            vec2 fLocal = vec2(dot(eOff, eEast), dot(eOff, eNorth)) / 0.075;
            float fNoise = snoise(vec3(fLocal * 4.5, uActivityTime * 0.45)) * 0.22;
            float r1 = exp(-pow((fLocal.y - 0.26 - fNoise * 0.5) * 4.8, 2.0) - pow((fLocal.x + fNoise * 0.3) * 1.45, 2.0));
            float r2 = exp(-pow((fLocal.y + 0.26 + fNoise * 0.5) * 4.8, 2.0) - pow((fLocal.x - fNoise * 0.3) * 1.45, 2.0));
            float coreHalo = exp(-dot(fLocal, fLocal) * 1.25) * 0.42;
            float earlyPeak = uActivityEvent * (1.0 - smoothstep(0.38, 0.92, max(uActivityProgress, 0.0)) * 0.65);
            flareStrength = clamp((r1 + r2 + coreHalo) * earlyPeak, 0.0, 1.4);
            contRad += vec3(2.4, 1.65, 0.58) * flareStrength;
          }
        }

        vec3 finalRgb = solarToneRoll(contRad);

        // Optional H-alpha (656.3 nm) schematic false-color chromosphere mode.
        if (uSolarFilter > 0.005) {
          float spicule = 0.5 + 0.5 * snoise(vActivityDir * 96.0 + vec3(uActivityTime * .14, 0.0, -uActivityTime * .10));
          float fibril = 0.5 + 0.5 * snoise(vActivityDir * 34.0 + vec3(spicule * 0.65, uActivityTime * .06, -spicule * 0.45));
          float chromoTex = clamp(gran * 0.52 + spicule * 0.32 + fibril * 0.26, 0.0, 1.6);
          float haLimb = 0.54 + 0.46 * pow(mu, 0.58);
          vec3 haRad = mix(vec3(0.40, 0.018, 0.006), vec3(1.04, 0.13, 0.028), clamp(chromoTex * 0.82, 0.0, 1.0)) * haLimb;
          // Bright chromospheric spicule rim right along the limb.
          haRad += vec3(0.95, 0.13, 0.055) * pow(1.0 - mu, 4.4) * (0.65 + 0.35 * spicule);
          // Dark absorption filaments snaking along mid-latitude neutral lines.
          float filaments = evaluateSolarFilaments(vActivityDir, uSolarDays);
          haRad = mix(haRad, vec3(0.08, 0.003, 0.002), filaments * 0.84 * uActivityEnabled);
          // Dark sunspot umbrae and fibrous active-region plage across the chromosphere disc.
          haRad = mix(haRad, vec3(0.045, 0.003, 0.002), spotDark * 0.90);
          haRad += vec3(0.88, 0.28, 0.065) * faculae * (1.0 - spotDark * 0.78) * (0.58 + 0.42 * fibril);
          haRad += vec3(2.8, 1.35, 0.95) * flareStrength;
          finalRgb = mix(finalRgb, solarToneRoll(haRad), uSolarFilter);
        }

        diffuseColor.rgb *= finalRgb;
      #endif
    `,
  });
}

function attachEarthClouds(record) {
  record.body.clouds.material.opacity = 0.9;
  patchMaterial(record.body.clouds.material, "earth-clouds", record.uniforms, {
    map_fragment: "diffuseColor.rgb *= vec3(.96, .98, 1.0);",
    alphamap_fragment: /* glsl */ `
      vec3 cloudDir = normalize(vActivityDir);
      vec2 cloudUv = directionUv(cloudDir);
      float cloudDensity = earthCloudDensity(cloudUv, cloudDir);
      // A grazing view cuts a longer path through thin cloud. Bound the
      // enhancement near the limb so gaps in the deck remain visible.
      float grazing = 1.0 - smoothstep(.0, .65, dot(normalize(vViewPosition), normalize(vNormal)));
      diffuseColor.a *= cloudDensity * (1.0 + .48 * grazing * (1.0 - cloudDensity) * (1.0 - uObservedClouds));
    `,
    emissivemap_fragment: /* glsl */ `
      #include <emissivemap_fragment>
      vec2 thunderDelta = earthStormDelta(cloudUv) - vec2(.014, .006);
      float thunderArea = exp(-dot(thunderDelta,thunderDelta) * 3700.0);
      float flash = pow(max(sin(uActivityTime * 4.7),0.0), 18.0);
      totalEmissiveRadiance += vec3(.48,.65,1.0) * thunderArea * flash
        * uActivityEvent * uActivityDetail * uActivityEnabled * (1.0 - uObservedClouds) * 1.3;
    `,
    lights_fragment_end: /* glsl */ `
      #include <lights_fragment_end>
      vec3 cloudSun = normalize(uSurfaceToCloud * uSurfaceSun);
      vec3 stretch = vec3(1.0, 1.0 / uBodyPolarRatio, 1.0);
      float cloudSunDot = dot(normalize(cloudDir * stretch), cloudSun);
      // Gentle sunward cloud-top relief so dense polar/Antarctic decks show billow depth
      // instead of reading as a flat bright slab.
      vec3 sunRay = normalize(cloudSun * stretch);
      vec3 sunTan = sunRay - cloudDir * dot(cloudDir, sunRay);
      vec3 sunwardDir = normalize(cloudDir + sunTan * mix(.0052, .0026, max(0.0, cloudSunDot)));
      float densitySunward = earthCloudDensity(directionUv(sunwardDir), sunwardDir);
      float relief = clamp((cloudDensity - densitySunward) * 2.4, -0.34, 0.34);
      float lowSunFactor = 1.0 - smoothstep(0.05, 0.72, max(cloudSunDot, 0.0));
      float reliefShade = 1.0 + relief * (0.24 + 0.38 * lowSunFactor);
      float polarZone = smoothstep(0.62, 0.92, abs(cloudDir.y));
      float denseMask = smoothstep(0.38, 0.95, cloudDensity);
      float deckAtten = 1.0 - denseMask * (0.07 + 0.13 * polarZone);
      vec3 troughTint = mix(vec3(0.88, 0.93, 1.0), vec3(1.0), smoothstep(-0.28, 0.14, relief));
      float grazingWarm = smoothstep(-0.04, 0.12, cloudSunDot) * (1.0 - smoothstep(0.12, 0.34, cloudSunDot));
      reflectedLight.directDiffuse *= reliefShade * deckAtten * troughTint
        * mix(vec3(1.0), vec3(1.05, 0.94, 0.85), grazingWarm * 0.45);
      reflectedLight.indirectDiffuse *= (1.0 - denseMask * 0.14 * polarZone) * troughTint;
      // Soft atmospheric twilight scatter bridging the sunlit polar cloud deck into polar night.
      float twilightWrap = smoothstep(-0.18, 0.02, cloudSunDot) * (1.0 - smoothstep(0.04, 0.24, cloudSunDot));
      reflectedLight.indirectDiffuse += vec3(0.028, 0.046, 0.095) * twilightWrap * (0.55 + 0.45 * cloudDensity);
    `,
  });
}

function attachEarthSurface(record) {
  patchMaterial(record.body.mesh.material, "earth-surface", record.uniforms, {
    emissivemap_fragment: /* glsl */ `
      #include <emissivemap_fragment>
      // The terminator band, the city threshold and the brightness are shared with the
      // landing sky, which draws the same Earth from further away.
      totalEmissiveRadiance += earthNightLights(texture2D(uNightTexture,vActivityUv).rgb,
        earthNightFactor(vActivityDir,uSurfaceSun),uNightEnabled);
    `,
    lights_fragment_end: /* glsl */ `
      #include <lights_fragment_end>
      if (uCloudVisible > .5 && uShadowEnabled > .5) {
        vec3 cloudDirection = earthCloudRay(vActivityDir, uSurfaceSun);
        float density = earthCloudDensity(directionUv(cloudDirection), cloudDirection);
        float transmission = 1.0 - density * mix(.18, .55, density);
        reflectedLight.directDiffuse *= transmission;
        reflectedLight.directSpecular *= transmission;
      }
    `,
  });
}



// Ring region data, supplied per vertex by the ring system geometry. Declared only for
// the ring surface material, because a fragment varying with no matching vertex
// declaration fails program validation on every other material that shares `common`.
const ringSurfaceVaryings = /* glsl */ `
  ${RING_DISPLAY_GLSL}
  varying vec4 vRingProfile;
  varying float vRingRegion;
  // Fraction of the drawn band that is the ring itself. A ring narrower than a pixel is
  // drawn widened so the rasteriser always finds it, and its opacity is scaled by this
  // fraction so the light it contributes is unchanged.
  varying float vRingCoverage;
`;

// Minimum screen width an annulus is drawn at, in device pixels.
//
// A ring drawn at its measured width is thinner than a pixel once you are far enough
// away: Uranus's rings are 1.6 to 58 km against roughly 100 km per pixel at the framing
// this was reported from, so every one of them lands between 0.02 and 0.6 of a pixel. At
// that size the rasteriser's fixed sample positions catch a ribbon on some pixels and
// miss it on others, and a ring that should read as a faint continuous line reads as
// scattered specks instead. Widening the band to a pixel and a half makes the coverage
// deterministic, and dividing the opacity by the same factor keeps the total light
// correct, so the ring appears as the faint line it is.
//
// This base coverage is antialiasing, not a visibility boost. A ring covering a
// thousandth of a pixel still contributes a thousandth of a pixel of light, it just
// contributes it along the whole line instead of at scattered points.
// Uranus then applies the separate, labelled presentation in ring-display.js.
const RING_MIN_PIXELS = 1.5;




function attachRingSurface(record) {
  Object.assign(record.uniforms, createRingDisplayUniforms(record.body.id));
  record.body.ring.userData.ambientGap = record.uniforms.uKeelerDisplayGap.value;
  patchMaterial(record.body.ring.material, "ring-surface", record.uniforms, {
    // Opacity and reflectance both read the region the fragment belongs to, carried
    // as a vertex attribute from the ring geometry, so a gap that lets sunlight
    // through also lets the background through and cannot disagree with the region
    // whose optical depth it is using. The Lambert result is thrown away and replaced
    // by the slab term: a ring particle layer is not an opaque surface, and treating
    // it as one is what forced the old display contrast boost. The base colour no
    // longer comes from the ring texture: that image's RGB varies with radius but not
    // with any measured property, so it is not sampled here.
    map_fragment: /* glsl */ `
      // Daphnis is enlarged in overview space; its physical gap would cut
      // through the portrait. Expand ONLY this visual gap on close approach.
      if (uKeelerDisplayGap.z > 0.) {
        vec2 centre = uKeelerDisplayGap.xy, p = vActivityPosition.xy;
        float r = length(centre), cut = uKeelerDisplayGap.z;
        if (uKeelerDisplayGap.w > 0.) {
          float dx = abs(atan(centre.x*p.y - centre.y*p.x, dot(centre,p))) * r / uKeelerDisplayGap.w;
          cut *= 1. - smoothstep(24.,42.,dx);
        }
        if (abs(length(p) - r) < cut) discard;
      }
      vec3 ringSunLocal = normalize(uRingSun);
      vec3 ringViewLocal = normalize(uRingCamera - vActivityPosition);
      float ringMu0 = clamp(abs(ringSunLocal.z), .001, 1.0);
      float ringMu = clamp(abs(ringViewLocal.z), .001, 1.0);
      float ringTau = vRingProfile.r;
      float ringAlbedoW = vRingProfile.g;
      float ringSurge = vRingProfile.b;
      vec3 ringColour = ringDisplayColour(ringParticleColour(vRingProfile.a));
      float ringCosAlpha = dot(ringSunLocal, ringViewLocal);
      diffuseColor.a = ringDisplayOpacity(1.0 - exp(-ringTau / ringMu), vRingCoverage, ringTau);
    `,
    lights_fragment_end: /* glsl */ `
      #include <lights_fragment_end>
      #define RING_DISPLAY_LEVEL ${RING_DISPLAY_LEVEL.toFixed(2)}
      // Overwrite the Lambert result rather than replacing the lighting chunks: the
      // surrounding chunks declare variables that later stages still read.
      // The planet's shadow on the rings. vActivityPosition is the annulus's true
      // position, not the widened one the rasteriser was given, so the shadow edge stays
      // on the measured radius. It is already in units of the equatorial radius, which is
      // how the ring geometry is built and how the planet's own shader hands its surface
      // point to ringTransmission, so dividing it by uBodyRadius was shrinking every ring
      // point to a fraction of the planet and growing the shadow into the whole
      // anti-sunward half of the ring system.
      float ringOcclusion = mix(
        1.0, planetTransmission(vActivityPosition, ringSunLocal), uShadowEnabled);
      // The two faces of the ring are not the same surface. The side the sun is on
      // reflects sunlight off its particles; the other side is only lit by what crossed
      // the slab, which is why the unlit face of an optically thick ring reads as nearly
      // black while the thin C ring stays legible through it. Which face the camera is on
      // is the product of the two cosines from the ring normal: positive means the sun and
      // the camera are on the same side.
      float ringFacing = ringSunLocal.z * ringViewLocal.z;
      float ringRadiance = ringFacing > 0.0
        ? ringSlabReflectance(ringTau, ringAlbedoW, ringMu, ringMu0, ringCosAlpha, vRingRegion, uRingPhaseG)
          // The opposition surge was fitted to the ring's reflected I/F; there is no
          // measured surge in transmission, and the coherent forward peak is not modelled.
          * ringOppositionSurge(ringCosAlpha, ringSurge)
        : ringSlabTransmittance(ringTau, ringAlbedoW, ringMu, ringMu0, ringCosAlpha, vRingRegion, uRingPhaseG);
      ringRadiance = ringDisplayRadiance(ringRadiance, ringTau, ringMu0, ringFacing);
      ringRadiance *= ringOcclusion * RING_DISPLAY_LEVEL;
      reflectedLight.directDiffuse = ringColour * ringRadiance;
      reflectedLight.directSpecular = vec3(0.0);
      reflectedLight.indirectDiffuse = vec3(0.0);
      reflectedLight.indirectSpecular = vec3(0.0);
    `,
  });
}

// Mars's seasonal caps & permanent polar morphology are owned by mars-polar.js,
// and its orbital limb atmosphere, water-ice clouds & regional dust storms are owned
// by mars-atmosphere.js (both shared between overview and landing skies).
function ensureMarsFrostUniforms(record) {
  record.marsPolar ??= createMarsPolarUniforms();
  record.marsAtmo ??= createMarsAtmosphereUniforms();
  record.marsDustOrigin ??= marsDustStormOrigin(0);
}

function attachMarsFrost(record, material = record.body.mesh?.material) {
  if (!material) return;
  ensureMarsFrostUniforms(record);
  patchMarsPolar(material, record.marsPolar);
  patchMarsSurfaceAtmosphere(material, record.marsAtmo);
}

function attachMarsAtmosphereShell(record) {
  if (record.marsAtmoShell) return;
  ensureMarsFrostUniforms(record);
  record.marsAtmoShell = createMarsAtmosphereShell({ uniforms: record.marsAtmo });
  record.body.mesh.add(record.marsAtmoShell.mesh);
  record.extras.push(record.marsAtmoShell.mesh);
}

function makeRandom(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function createProminences(record) {
  const { group, anchor } = createSolarProminences({
    activityTime: record.uniforms.uActivityTime,
    activityEvent: record.uniforms.uActivityEvent,
    solarFilter: record.uniforms.uSolarFilter,
  });
  record.body.mesh.add(group);
  record.prominenceAnchor = anchor;
  record.prominences = group;
  record.extras.push(group);
}

function createParticles(record, kind) {
  const count = kind === "rings" ? 6500 : kind === "solar" ? 1800 : 1400;
  const random = makeRandom(kind === "rings" ? 5129 : 9387);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3),
  );
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  let positionCode;
  if (kind === "rings") {
    positionCode = /* glsl */ `
      float radius = 1.29 + aSeed.x * 1.045;
      float angle = aSeed.y * 6.2831853 + uActivityTime * .24 / pow(radius / 1.29, 1.5);
      vec3 p = vec3(cos(angle) * radius, (aSeed.z - .5) * .006, sin(angle) * radius);
      vRingUv = (radius - uRingSpan.x) / max(uRingSpan.y - uRingSpan.x, .0001);
      float detailGain = mix(.045, .135, smoothstep(.35, 1.0, uActivityDetail));
      float ringFace = uRingSun.z * uRingCamera.z;
      float faceGain = mix(.16, 1.0, smoothstep(-.02, .05, ringFace));
      float sunGain = .35 + .65 * sqrt(clamp(abs(uRingSun.z), 0.0, 1.0));
      vAlpha = detailGain * faceGain * sunGain * (.45 + aSeed.z * .55);
      vec3 pScaled = vec3(p.x, p.y / uBodyPolarRatio, p.z);
      vec3 sunScaled = vec3(uSurfaceSun.x, uSurfaceSun.y / uBodyPolarRatio, uSurfaceSun.z);
      float sunLen = length(sunScaled);
      float along = dot(pScaled, sunScaled) / max(sunLen, .0001);
      float closest = length(cross(pScaled, sunScaled)) / max(sunLen, .0001);
      float feather = .008 + max(-along, 0.0) * tan(uSunAngularRadius);
      float visibility = along < 0.0 ? smoothstep(1.0 - feather, 1.0 + feather, closest) : 1.0;
      vAlpha *= mix(1.0, visibility, uShadowEnabled);
    `;
  } else if (kind === "solar") {
    positionCode = /* glsl */ `
      float progress = clamp(uActivityProgress, 0.0, 1.0);
      vec3 axis = normalize(uEruptionAxis);
      vec3 refUp = abs(axis.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
      vec3 side = normalize(cross(axis, refUp));
      vec3 up = cross(axis, side);
      float angle = aSeed.x * 6.2831853 + progress * 1.4;
      float travel = max(progress - aSeed.z * .30, 0.0) * (1.25 + aSeed.w * 1.45);
      // Concentrate ejecta along an expanding magnetic shock sheath rather than a uniform dust cone.
      float ringProfile = mix(0.68, 1.0, sqrt(aSeed.y));
      float spread = (.045 + travel * .22) * ringProfile;
      vec3 direction = normalize(axis + (side * cos(angle) + up * sin(angle)) * spread);
      vec3 p = direction * (1.008 + travel);
      vHeat = clamp(1.0 - travel * 0.62, 0.0, 1.0);
      vAlpha = sin(progress * 3.14159265) * .72 * step(0.0,uActivityProgress) * smoothstep(.0,.04,travel) * (0.45 + 0.55 * (1.0 - aSeed.w * 0.5));
    `;
  } else if (kind === "ice" || kind === "volcanic") {
    // Each body's plumes rise from its own surface point: Enceladus vents along its south polar
    // fractures, Triton's nitrogen plumes sit in its south polar region. The vent spread stays a
    // rendering detail; the axis is the part that has to be the right body's.
    const plumeAxis = kind === "ice" ? (record.body.id === "triton" ? tritonPlumeAxis : icePlumeAxis) : volcanicAxis;
    record.plumeAnchorAxis = plumeAxis;
    const ventAxis = kind === "ice"
      ? `normalize(vec3(${plumeAxis.toArray().join(',')}) + vec3(vent * .012, 0., vent * .012))`
      : `vec3(${volcanicAxis.toArray().join(',')})`;
    positionCode = /* glsl */ `
      float age = fract(aSeed.x + uActivityTime * .16);
      float azimuth = aSeed.y * 6.2831853;
      float vent = floor(aSeed.z * 4.0);
      vec3 axis = ${ventAxis};
      vec3 side = normalize(cross(axis, vec3(1.0, 0.0, 0.0)));
      vec3 up = cross(axis, side);
      float height = ${kind === "ice" ? "age * (.22 + aSeed.w * .42)" : "sin(age * 3.14159265) * (.10 + aSeed.w * .13)"};
      float spread = age * (.016 + aSeed.z * .16);
      vec3 p = axis * (1.002 + height * (.65 + uActivityEvent * .7))
        + (side * cos(azimuth) + up * sin(azimuth)) * spread;
      vAlpha = sin(age * 3.14159265) * (.16 + uActivityEvent * .58);
    `;
  } else {
    // Martian suspended dust particles: concentrate lofted dust around the active regional dust storm
    // front and strictly gate illumination by local solar incidence so Mars's night hemisphere never
    // shows glowing brown specks.
    positionCode = /* glsl */ `
      float inStorm = step(0.28, aSeed.y);
      float age = fract(aSeed.x + uActivityTime * (.028 + aSeed.z * .022));
      float stormSpread = 0.08 + 0.14 * clamp(uMarsDustProgress, 0.0, 1.0);
      float uStorm = fract(uMarsDustCenter.x + (age - 0.35) * stormSpread * 1.45 + (aSeed.w - 0.5) * stormSpread * 0.9);
      float vStorm = clamp(uMarsDustCenter.y + (aSeed.z - 0.5) * stormSpread * 0.65 - (age - 0.35) * stormSpread * 0.22, 0.12, 0.86);
      float uBg = fract(aSeed.x + uActivityTime * (.004 + aSeed.z * .003));
      float vBg = 0.5 + (aSeed.y - 0.5) * 0.52 + 0.025 * sin(uActivityTime * 0.16 + aSeed.x * 18.0);
      float u = mix(uBg, uStorm, inStorm);
      float v = mix(vBg, vStorm, inStorm);
      float phi = u * 6.2831853;
      float lat = (v - 0.5) * 3.14159265;
      vec3 dir = vec3(-cos(phi) * cos(lat), sin(lat), sin(phi) * cos(lat));
      float loft = mix(0.004 + aSeed.w * 0.008, 0.006 + sin(age * 3.14159265) * (0.011 + aSeed.w * 0.010), inStorm);
      vec3 p = dir * vec3(1.0, uBodyPolarRatio, 1.0) * (1.0 + loft);
      float sunLit = smoothstep(-0.08, 0.24, dot(normalize(dir), normalize(uSurfaceSun)));
      float lifeAlpha = mix(0.06 + 0.08 * aSeed.z, sin(age * 3.14159265) * (0.58 * uActivityEvent), inStorm);
      vHeat = clamp(0.3 + 0.7 * sunLit, 0.0, 1.0);
      vAlpha = lifeAlpha * sunLit * (0.45 + 0.55 * aSeed.z);
    `;
  }
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...record.uniforms,
      ...(kind === 'dust' && record.marsAtmo
        ? {
            uMarsDustCenter: record.marsAtmo.uMarsDustCenter,
            uMarsDustProgress: record.marsAtmo.uMarsDustProgress,
          }
        : {}),
      // A convective cloud outbreak does not brighten the ring particles.
      ...(kind === 'rings' ? { uActivityEvent: { value: 0 } } : {}),
      uParticleScale: { value: 1 },
      uParticleColor: {
        value: new THREE.Color(
          kind === "ice"
            ? "#c9eaf7"
            : kind === "volcanic"
              ? "#ead7a1"
              : kind === "solar"
                ? "#ff9b37"
                : kind === "rings"
                  ? "#e1d4ad"
                  : "#d99362",
        ),
      },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uActivityTime;
      uniform float uActivityEvent;
      uniform float uActivityProgress;
      uniform float uParticleScale;
      uniform vec3 uSurfaceSun;
      uniform float uShadowEnabled;
      uniform float uSunAngularRadius;
      uniform vec3 uEruptionAxis;
      uniform float uBodyPolarRatio;
      ${kind === "rings" ? `uniform float uActivityDetail;\nuniform vec2 uRingSpan;\nuniform vec3 uRingSun;\nuniform vec3 uRingCamera;\nvarying float vRingUv;` : ""}
      ${kind === "dust" ? `uniform vec2 uMarsDustCenter;\nuniform float uMarsDustProgress;` : ""}
      varying float vAlpha;
      varying float vHeat;
      void main() {
        vHeat = 0.5;
        ${positionCode}
        vec4 viewPosition = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * viewPosition;
        float modelScale = length(modelMatrix[0].xyz);
        gl_PointSize = clamp(uParticleScale * modelScale * (${kind === "ice" ? ".005 + aSeed.w * .006" : kind === "solar" ? ".0024 + aSeed.w * .0036" : kind === "rings" ? ".0012 + aSeed.w * .0016" : ".0018 + aSeed.w * .0024"})
          / max(-viewPosition.z, .000000001), ${kind === "rings" ? ".5, 2.2" : `.6, ${kind === "solar" ? "5.2" : "4.0"}`});
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uParticleColor;
      uniform float uSolarFilter;
      ${kind === "rings" ? `uniform sampler2D uRingOpticalDepth;\nvarying float vRingUv;` : ""}
      varying float vAlpha;
      varying float vHeat;
      void main() {
        float r = length(gl_PointCoord - .5) * 2.0;
        if (r > 1.0) discard;
        float alpha = (1.0 - smoothstep(.20, 1.0, r)) * vAlpha;
        ${kind === "rings" ? `
          float ringTau = texture2D(uRingOpticalDepth, vec2(clamp(vRingUv, 0.0, 1.0), 0.5)).r;
          alpha *= smoothstep(.14, .72, ringTau);
          if (alpha < .002) discard;
        ` : ""}
        vec3 col = uParticleColor;
        ${kind === "solar" ? `
          vec3 cool = mix(vec3(0.90, 0.14, 0.02), vec3(0.86, 0.05, 0.08), uSolarFilter);
          vec3 warm = mix(vec3(1.0, 0.52, 0.10), vec3(1.0, 0.24, 0.18), uSolarFilter);
          vec3 hot = mix(vec3(1.0, 0.92, 0.62), vec3(1.0, 0.62, 0.45), uSolarFilter);
          col = mix(cool, warm, smoothstep(0.05, 0.55, vHeat));
          col = mix(col, hot, smoothstep(0.55, 0.98, vHeat));
        ` : kind === "dust" ? `
          col *= mix(vec3(0.74, 0.42, 0.26), vec3(1.08, 0.92, 0.78), vHeat);
        ` : ""}
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: kind === "dust" ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  record.body.mesh.add(points);
  record.extras.push(points);
  record.particles.push({ mesh: points, count, kind });
}

export function createDynamics(objects, { defer = false } = {}) {
  let enabled = true;
  let focus = null;
  let mobile = false;
  let rate = 1;
  const records = new Map();
  const surfaceRotation = new THREE.Quaternion();
  const cloudRotation = new THREE.Quaternion();
  const rotationMatrix = new THREE.Matrix4();
  // Shared optical-depth profile for the ring shadow lookups, and the solved
  // multiple-scattering table the ring surface reads.
  let ringOpticalDepth = createOverviewRingOpticalDepth();
  let ringScattering = null;
  const ringCamera = new THREE.Vector3();
  const inverseRingMatrix = new THREE.Matrix4();
  for (const body of objects.values()) {
    const record = {
      body,
      time: 0,
      eventStart: -1000,
      eventCount: 0,
      nextEvent: 12,
      detailReady: false,
      extras: [],
      particles: [],
      uniforms: {
        uActivityTime: { value: 0 },
        uActivityEnabled: { value: 1 },
        uActivityDetail: { value: 0 },
        uActivityEvent: { value: 0 },
        uActivityProgress: { value: -1 },
        uFlowPhase: { value: 0 },
        uWeatherOffset: { value: new THREE.Vector3() },
        uSurfaceSun: { value: new THREE.Vector3(1, 1, 1).normalize() },
        uRingSun: { value: new THREE.Vector3(1, 1, 1).normalize() },
        uSurfaceToCloud: { value: new THREE.Matrix3() },
        uCloudTexture: { value: body.clouds?.material.alphaMap || null },
        uObservedCloudPrevious: { value: body.clouds?.material.alphaMap || null },
        uObservedCloudNext: { value: body.clouds?.material.alphaMap || null },
        uObservedClouds: { value: 0 },
        uObservedCloudAvailable: { value: 0 },
        uObservedCloudBlend: { value: 1 },
        uCloudAvailable: { value: body.clouds?.material.alphaMap ? 1 : 0 },
        uNightTexture: { value: body.nightMap || null },
        uRingOpticalDepth: { value: ringOpticalDepth },
        uRingScattering: { value: null },
        uRingScatteringRow: { value: 0 },
        uRingScatteringRows: { value: 0 },
        uRingSpan: { value: new THREE.Vector2(RING_INNER, RING_OUTER) },
        uRingCamera: { value: new THREE.Vector3(0, 0, 1) },
        uKeelerDisplayGap: { value: new THREE.Vector4() },
        // Henyey-Greenstein asymmetry of this system's ring particles, negative
        // because they backscatter. Saturn's is measured; the other systems fall back
        // to it, which BODY_MODELS.md states as an assumption.
        uRingPhaseG: { value: ringSystemFor(body.id)?.phaseG ?? 0 },
        uRingSurgeScale: { value: RING_SURGE_SCALE_RAD },
        // Viewport height in device pixels; the vertex widening turns it into a screen
        // width. Replaced every frame from the caller's pixelScale.
        uRingPixelScale: { value: 1080 },
        uCloudVisible: { value: 1 },
        uNightEnabled: { value: body.nightMap ? 1 : 0 },
        uShadowEnabled: { value: 1 },
        uBodyPolarRatio: { value: body.shape?.[1] || 1 },
        uSunAngularRadius: { value: 0.0005 },
        uSolarFilter: { value: 0 },
        uEruptionAxis: { value: solarEruptionAxis.clone() },
        ...(body.moonTransitUniforms || {}),
      },
      eruptionAxis: solarEruptionAxis.clone(),
      solarCycle: 0.5,
    };
    records.set(body.id, record);
    if (!defer) activate(body.id);
  }

  function patchSurfaceMaterial(id, material) {
    const record = records.get(id);
    if (!record || !material) return false;
    const body = record.body;
    if (body.id === "mars") {
      attachMarsFrost(record, material);
      return true;
    }
    if (body.id === "saturn") {
      patchMaterial(material, body.id, record.uniforms, {
        lights_fragment_begin: moonTransitDirectLighting(saturnDirectLighting(
          // Origin the shadow ray at the real surface point. Re-normalising it would
          // lift the ray off a flattened globe and slide the band in latitude.
          "ringTransmission(vActivityPosition,normalize(vActivityViewToLocal * directLight.direction))",
        )),
      });
      patchSaturnWeather(material, record.weather);
      return true;
    }
    if (body.id === "venus") {
      patchVenusWeather(material, record.weather);
      return true;
    }
    if (body.id === "jupiter") {
      patchMaterial(material, body.id, record.uniforms, {
        lights_fragment_begin: moonTransitDirectLighting(),
      });
      patchJupiterWeather(material, record.weather);
      return true;
    }
    if (body.id === "uranus") {
      patchUranusWeather(material, record.weather);
      return true;
    }
    if (body.id === "neptune") {
      patchMaterial(material, body.id, record.uniforms, {
        lights_fragment_begin: moonTransitDirectLighting(),
      });
      patchNeptuneWeather(material, record.weather);
      return true;
    }
    return false;
  }

  function activate(id, { deferSurface = false } = {}) {
    const record = records.get(id);
    if (!record || record.activated) return;
    record.activated = true;
    const body = record.body;
    refreshTextures(id);
    if (body.id === "sun") attachSolarSurface(record);
    if (body.id === "mars") {
      ensureMarsFrostUniforms(record);
      attachMarsAtmosphereShell(record);
      if (!deferSurface) attachMarsFrost(record);
    }
    if (body.id === "earth") {
      attachEarthClouds(record);
      attachEarthSurface(record);
      record.surfaceAerial = createSurfaceAerialUniforms("earth");
      patchPlanetarySurfaceAtmosphere(body.mesh.material, record.surfaceAerial, "earth");
    }
    if (body.id === "io") {
      patchMaterial(body.mesh.material, "io", record.uniforms, {
        emissivemap_fragment: /* glsl */ `
          #include <emissivemap_fragment>
          vec3 p = normalize(vActivityDir);
          float hot = exp(-pow(length(p - normalize(vec3(.07,.19,.98))) / .038, 2.0))
            + .6 * exp(-pow(length(p - normalize(vec3(-.78,-.32,.53))) / .025, 2.0))
            + .5 * exp(-pow(length(p - normalize(vec3(.61,-.51,-.60))) / .030, 2.0));
          float pulse = .75 + .25 * sin(uActivityTime * 1.8 + weatherNoise(p * 20.0));
          totalEmissiveRadiance += vec3(1.0,.12,.006) * hot * pulse
            * (.45 + uActivityEvent * 3.0) * uActivityEnabled;
        `,
      });
    }
    if (
      ["venus", "jupiter", "saturn", "uranus", "neptune", "titan"].includes(
        body.id,
      )
    ) {
      // Venus, Jupiter, Saturn, Uranus and Neptune own their map stage through dedicated
      // weather modules; Titan keeps the shared gasMap flow. Uniforms are always created
      // upfront so snapshots, polar maps and lighting sync stay valid even when the heavy
      // surface shader is deferred for fast overview startup.
      if (body.id === "titan") {
        patchMaterial(body.mesh.material, body.id, record.uniforms, {
          map_fragment: gasMap(body.id),
        });
        record.surfaceAerial = createSurfaceAerialUniforms("titan");
        patchPlanetarySurfaceAtmosphere(body.mesh.material, record.surfaceAerial, "titan");
      }
      if (body.id === 'saturn') {
        record.weather = createSaturnWeatherUniforms();
        if (body.saturnNorthSpringMap) {
          record.weather.uSaturnNorthSpringMap.value = body.saturnNorthSpringMap;
          record.weather.uSaturnNorthSpringReady.value = 1;
        }
        if (body.saturnNorthSummerMap) {
          record.weather.uSaturnNorthSummerMap.value = body.saturnNorthSummerMap;
          record.weather.uSaturnNorthSummerReady.value = 1;
        }
      }
      if (body.id === 'venus') {
        record.weather = createVenusWeatherUniforms();
      }
      if (body.id === 'jupiter') {
        record.weather = createJupiterWeatherUniforms();
        if (body.jupiterNorthPoleMap) {
          record.weather.uJupiterNorthPoleMap.value = body.jupiterNorthPoleMap;
          record.weather.uJupiterNorthPoleReady.value = 1;
        }
        if (body.jupiterSouthPoleMap) {
          record.weather.uJupiterSouthPoleMap.value = body.jupiterSouthPoleMap;
          record.weather.uJupiterSouthPoleReady.value = 1;
        }
      }
      if (body.id === 'uranus') {
        record.weather = createUranusWeatherUniforms();
        record.uranusStormOrigin = uranusStormOrigin(0, 0.96);
      }
      if (body.id === 'neptune') {
        record.weather = createNeptuneWeatherUniforms();
        record.vortexOrigin = neptuneVortexOrigin(0);
      }
      if (!deferSurface && body.id !== "titan") {
        patchSurfaceMaterial(body.id, body.mesh.material);
      }
    }
    if (body.ring && ringSystems[body.id]) attachRingSurface(record);
    if (id === focus) ensureDetail(record);
  }

  function refreshTextures(id) {
    const record = records.get(id);
    if (!record) return;
    const { body, uniforms } = record;
    const clouds = body.clouds?.material.alphaMap || null;
    uniforms.uCloudTexture.value = clouds;
    uniforms.uCloudAvailable.value = clouds ? 1 : 0;
    uniforms.uNightTexture.value = body.nightMap || null;
  }

  function ensureDetail(record) {
    if (record.detailReady) return;
    record.detailReady = true;
    if (record.body.id === "sun") {
      if (!record.prominences) createProminences(record);
      if (!record.eruptionLoop) {
        record.eruptionLoop = createSolarEruptionLoop({
          activityTime: record.uniforms.uActivityTime,
          activityProgress: record.uniforms.uActivityProgress,
          solarFilter: record.uniforms.uSolarFilter,
        });
        record.eruptionLoop.setAxis(record.eruptionAxis);
        record.body.mesh.add(record.eruptionLoop.group);
        record.extras.push(record.eruptionLoop.group);
      }
      createParticles(record, "solar");
    }
    if (record.body.id === "mars") {
      attachMarsAtmosphereShell(record);
      createParticles(record, "dust");
    }
    if (record.body.id === "saturn") createParticles(record, "rings");
    if (record.body.id === "enceladus") createParticles(record, "ice");
    if (record.body.id === "triton") createParticles(record, "ice");
    if (record.body.id === "io") createParticles(record, "volcanic");
    if (record.body.id === 'ceres' || record.body.id === 'europa') {
      const jet = record.body.id === 'europa';
      const body = record.body;
      const { latitude, longitude } = jet ? EUROPA_PLUME : OCCATOR;
      const up = uvDirection(geographicUv(latitude, longitude));
      const point = shapeSurfacePoint(body, up.clone());
      const normal = shapeSurfaceNormal(body, point.clone());
      const anchor = new THREE.Group();
      anchor.position.copy(point);
      anchor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      const volume = createVolatileScatter(jet ? 'jet' : 'mist');
      anchor.add(volume.mesh);
      body.mesh.add(anchor);
      record.volatile = { ...volume, point, normal, up, strength: 0, altitudeSine: 0,
        length: jet ? EUROPA_PLUME.heightKm * EUROPA_PLUME.displayHeightScale / physicalData.europa.radiusKm : 0 };
      if (!jet) {
        volume.mesh.position.y = 0.010;
        volume.mesh.scale.set(0.081, 0.019, 0.068);
      }
    }
    if (record.body.id === "earth" && !record.earthAurora) {
      record.earthAurora = createEarthAurora({
        activityTime: record.uniforms.uActivityTime,
        activityEvent: record.uniforms.uActivityEvent,
      });
      record.body.mesh.add(record.earthAurora.group);
      record.extras.push(record.earthAurora.group);
    }
    if (record.body.id === "ganymede" && !record.ganymedeAurora) {
      record.ganymedeAurora = createGanymedeAurora({
        activityTime: record.uniforms.uActivityTime,
        activityEvent: record.uniforms.uActivityEvent,
      });
      record.body.mesh.add(record.ganymedeAurora.group);
      record.extras.push(record.ganymedeAurora.group);
    }
  }

  function trigger(id = focus) {
    const record = records.get(id);
    if (!record || !enabled || id !== focus) return false;
    record.eventStart = record.time;
    record.eventCount++;
    record.nextEvent = record.time + activityProfiles[id].interval;
    if (id === 'sun') {
      // Anchor the flare and erupting magnetic flux rope to the strongest active sunspot
      // region on the current date (falling back to the fixed demo axis near deep minimum).
      const anchor = record.lastSunDate != null ? primarySunspotAnchor(record.lastSunDate) : null;
      const axis = anchor ? anchor.viewDirection.clone().normalize() : solarEruptionAxis.clone();
      record.eruptionAxis.copy(axis);
      record.uniforms.uEruptionAxis.value.copy(axis);
      record.eruptionLoop?.setAxis(axis);
    }
    if (id === 'saturn' && record.weather) {
      // A representative outbreak with no claimed observed longitude. Choose its
      // initial meridian once; afterwards the cloud and marker share the same drift.
      const sun = record.uniforms.uSurfaceSun.value;
      record.stormOrigin = Math.atan2(sun.z, -sun.x) / TAU;
      record.weather.uSaturnProgress.value = 0;
      record.weather.uSaturnStorm.value.fromArray(saturnStormUv(0, record.stormOrigin));
    }
    if (id === 'venus' && record.weather) {
      record.weather.uVenusProgress.value = 0;
    }
    if (id === 'jupiter' && record.weather) {
      record.weather.uJupiterProgress.value = 0;
    }
    if (id === 'uranus' && record.weather) {
      const sunY = record.uniforms.uSurfaceSun.value.y;
      record.uranusStormOrigin = uranusStormOrigin(record.eventCount, sunY);
      record.weather.uUranusSeed.value = record.eventCount;
      record.weather.uUranusProgress.value = 0;
      record.weather.uUranusStorm.value.fromArray(uranusStormUv(0, record.uranusStormOrigin));
    }
    if (id === 'neptune' && record.weather) {
      // Birthplace alternates hemispheres and steps the meridian per event; the drift
      // from there is shared with the landmark marker so both never disagree.
      record.vortexOrigin = neptuneVortexOrigin(record.eventCount);
      record.weather.uNeptuneSeed.value = record.eventCount;
      record.weather.uNeptuneProgress.value = 0;
      record.weather.uNeptuneSpot.value.fromArray(neptuneVortexUv(0, record.vortexOrigin));
    }
    if (id === 'mars' && record.marsAtmo) {
      record.marsDustOrigin = marsDustStormOrigin(
        record.eventCount,
        record.lastMarsLs ?? 255,
        record.uniforms.uSurfaceSun.value,
      );
      record.marsAtmo.uMarsDustProgress.value = 0;
      record.marsAtmo.uMarsDustCenter.value.fromArray(marsDustStormUv(0, record.marsDustOrigin));
    }
    return true;
  }

  function setFocus(id) {
    if (id === focus) return;
    focus = id;
    const record = records.get(id);
    if (record?.activated) {
      ensureDetail(record);
      if (record.time - record.eventStart > activityProfiles[id].duration)
        record.nextEvent = record.time + 11;
    }
  }

  // The caps move on the planet's own clock, so they are recomputed when the simulation date moves
  // by more than a fraction of a day rather than every frame.
  let marsFrostDay = null;
  function updateMarsFrost(date) {
    const mars = records.get("mars");
    if (!mars?.marsPolar || !date) return;
    // state.date is a millisecond number, not a string: Date.parse would give NaN here.
    const day = Math.floor(new Date(date).getTime() / 86400000);
    if (day === marsFrostDay) return;
    marsFrostDay = day;
    const polar = updateMarsPolarUniforms(mars.marsPolar, date);
    if (mars.marsAtmo) {
      const season = updateMarsAtmosphereSeasonUniforms(mars.marsAtmo, date);
      if (season) mars.lastMarsLs = season.solarLongitude;
      else if (polar) mars.lastMarsLs = polar.solarLongitude;
    }
  }

  function updateGanymedeAurora(date) {
    const ganymede = records.get("ganymede");
    if (!ganymede?.ganymedeAurora || date == null) return;
    ganymede.lastAuroraDate = date;
    ganymede.ganymedeAurora.update(date, enabled);
  }

  function update({ dt, moving, selected, isMobile, pixelScale, date, sunInView = false }) {
    setFocus(selected);
    mobile = isMobile;
    for (const [id, record] of records) {
      const observed = id === "earth" && record.uniforms.uObservedClouds.value > .5;
      const active = enabled && id === focus && !observed;
      const profile = activityProfiles[id];
      const prominencesVisible = id === "sun" && enabled && (active || sunInView);
      if (prominencesVisible && !record.prominences) createProminences(record);
      if (moving && enabled && (!focus || id === focus || prominencesVisible))
        record.time += dt * rate;
      if (
        moving &&
        active &&
        profile.automatic !== false &&
        !profile.illumination &&
        record.time >= record.nextEvent &&
        (id !== "venus" || record.body.layerVisible)
      )
        trigger(id);
      const progress = (record.time - record.eventStart) / profile.duration;
      const inEvent = progress >= 0 && progress <= 1;
      const envelope = inEvent
        ? Math.pow(Math.sin(progress * Math.PI), 0.8)
        : 0;
      const layerAvailable = id !== "venus" || record.body.layerVisible;
      record.uniforms.uActivityTime.value = record.time;
      if (id === "sun" && record.sunspots) {
        record.lastSunDate = date;
        record.solarCycle = date != null ? schematicSolarCycleActivity(date) : 0.5;
        record.activeSunspots = updateSolarSunspotUniforms(record.sunspots, date, enabled);
      }
      if (id === "mars") {
        updateMarsFrost(date);
        if (record.marsAtmo) {
          record.marsAtmo.uMarsAtmoTime.value = record.time;
          record.marsAtmo.uMarsAtmoEnabled.value = enabled ? 1 : 0;
          record.marsAtmo.uMarsAtmoDetail.value = active ? 1 : 0.25;
          record.marsAtmo.uMarsDustProgress.value = enabled && inEvent ? progress : -1;
          record.marsAtmo.uMarsDustEvent.value = enabled && inEvent ? envelope : 0;
          record.marsAtmo.uMarsDustCenter.value.fromArray(
            marsDustStormUv(inEvent ? record.time - record.eventStart : 0, record.marsDustOrigin),
          );
        }
      }
      if (id === "ganymede") updateGanymedeAurora(date);
      record.uniforms.uFlowPhase.value = (record.time / FLOW_PERIOD) % 1;
      record.uniforms.uWeatherOffset.value.set(
        Math.sin(record.time * 0.013) * 4,
        Math.cos(record.time * 0.017) * 3,
        Math.sin(record.time * 0.019) * 4,
      );
      record.uniforms.uActivityEnabled.value =
        enabled && layerAvailable ? 1 : 0;
      record.uniforms.uActivityDetail.value = active ? 1 : 0.12;
      record.uniforms.uActivityEvent.value = observed ? 0 : envelope;
      record.uniforms.uActivityProgress.value = inEvent ? progress : -1;
      if (record.volatile) {
        const volume = record.volatile;
        const body = record.body;
        const visible = active && body.physicalAvailable;
        if (id === 'ceres') {
          body.mesh.getWorldQuaternion(surfaceRotation);
          const localSun = body.sunDirection.clone().applyQuaternion(surfaceRotation.invert());
          volume.altitudeSine = volume.up.dot(localSun);
          volume.strength = occatorHazeStrength(volume.altitudeSine, visible);
        } else {
          const stage = candidatePlumeStage(progress, visible);
          const height = volume.length * stage.height;
          volume.mesh.position.y = height * 0.47;
          volume.mesh.scale.set(0.104 * stage.height, height * 0.56, 0.075 * stage.height);
          volume.strength = stage.strength;
        }
        volume.update({ strength: volume.strength, time: record.time, sun: body.sunDirection });
      }
      if (id === 'saturn' && record.weather) {
        record.weather.uSaturnTime.value = record.time;
        record.weather.uSaturnProgress.value = enabled && inEvent ? progress : -1;
        record.weather.uSaturnStorm.value.fromArray(saturnStormUv(inEvent ? record.time-record.eventStart : 0, record.stormOrigin));
      }
      if (id === 'venus' && record.weather) {
        record.weather.uVenusTime.value = record.time;
        record.weather.uVenusProgress.value = enabled && inEvent ? progress : -1;
        record.weather.uVenusCloudVisible.value = record.body.layerVisible ? 1 : 0;
        record.weather.uVenusActivity.value = enabled && layerAvailable ? (inEvent ? envelope : 0) : 0;
        record.weather.uVenusDetail.value = active ? 1 : 0.12;
      }
      if (id === 'jupiter' && record.weather) {
        record.weather.uJupiterTime.value = record.time;
        record.weather.uJupiterProgress.value = enabled && inEvent ? progress : -1;
        record.weather.uJupiterActivity.value = enabled ? (inEvent ? envelope : 0) : 0;
        record.weather.uJupiterDetail.value = active ? 1 : 0.12;
        record.weather.uJupiterEnabled.value = enabled ? 1 : 0;
        record.weather.uJupiterLightningEnabled.value = enabled ? 1 : 0;
      }
      if (id === 'uranus' && record.weather) {
        record.weather.uUranusTime.value = record.time;
        record.weather.uUranusProgress.value = enabled && inEvent ? progress : -1;
        record.weather.uUranusActivity.value = enabled ? (inEvent ? envelope : 0) : 0;
        record.weather.uUranusDetail.value = active ? 1 : 0.12;
        record.weather.uUranusEnabled.value = enabled ? 1 : 0;
        record.weather.uUranusStorm.value.fromArray(
          uranusStormUv(inEvent ? record.time - record.eventStart : 0, record.uranusStormOrigin),
        );
      }
      if (id === 'earth' && record.earthAurora) {
        record.earthAurora.update({
          sunLocal: record.uniforms.uSurfaceSun.value,
          enabled: enabled && id === focus,
        });
      }
      if (id === 'neptune' && record.weather) {
        record.weather.uNeptuneTime.value = record.time;
        record.weather.uNeptuneProgress.value = enabled && inEvent ? progress : -1;
        record.weather.uNeptuneActivity.value = enabled && layerAvailable ? (inEvent ? envelope : 0) : 0;
        record.weather.uNeptuneDetail.value = active ? 1 : 0.12;
        record.weather.uNeptuneSpot.value.fromArray(
          neptuneVortexUv(inEvent ? record.time - record.eventStart : 0, record.vortexOrigin),
        );
      }
      if (id === "titan" && record.body.clouds) {
        // A second, slower haze layer gives Titan's generated atmospheric map
        // visible motion without changing the dated body rotation.
        record.body.clouds.quaternion.copy(record.body.mesh.quaternion);
        record.body.clouds.rotateY(record.time * 0.00055);
        record.body.clouds.material.opacity = 0.24 + 0.08 * (0.5 + 0.5 * Math.sin(record.time * 0.17));
      }
      for (const extra of record.extras)
        extra.visible = extra === record.prominences
          ? prominencesVisible
          : extra === record.marsAtmoShell?.mesh
            ? true
            : extra === record.eruptionLoop?.group
              ? active && inEvent
              : extra === record.earthAurora?.group
                ? enabled && id === focus
                : active;
      for (const particle of record.particles) {
        particle.mesh.geometry.setDrawRange(
          0,
          mobile ? Math.floor(particle.count * 0.44) : particle.count,
        );
        particle.mesh.material.uniforms.uParticleScale.value = pixelScale;
        if (particle.kind === "solar")
          particle.mesh.visible = active && inEvent;
      }
      // The ring widening needs the viewport height every frame, the same value the
      // particles are sized with.
      if (record.uniforms.uRingPixelScale) record.uniforms.uRingPixelScale.value = pixelScale;
    }
  }

  return {
    update, activate, patchSurfaceMaterial, refreshTextures,
    setSaturnPolarMaps(springMap, summerMap) {
      const record = records.get('saturn');
      if (!record?.weather) return;
      if (springMap) {
        record.weather.uSaturnNorthSpringMap.value = springMap;
        record.weather.uSaturnNorthSpringReady.value = 1;
      }
      if (summerMap) {
        record.weather.uSaturnNorthSummerMap.value = summerMap;
        record.weather.uSaturnNorthSummerReady.value = 1;
      }
    },
    setJupiterPolarMaps(northMap, southMap) {
      const record = records.get('jupiter');
      if (!record?.weather) return;
      if (northMap) {
        record.weather.uJupiterNorthPoleMap.value = northMap;
        record.weather.uJupiterNorthPoleReady.value = 1;
      }
      if (southMap) {
        record.weather.uJupiterSouthPoleMap.value = southMap;
        record.weather.uJupiterSouthPoleReady.value = 1;
      }
    },
    setRingDetails(opticalDepth, scattering, rowBase) {
      ringOpticalDepth.dispose();
      ringOpticalDepth = opticalDepth;
      ringScattering = scattering;
      for (const [id, record] of records) {
        record.uniforms.uRingOpticalDepth.value = opticalDepth;
        record.uniforms.uRingScattering.value = scattering;
        record.uniforms.uRingScatteringRow.value = rowBase[id] ?? 0;
        record.uniforms.uRingScatteringRows.value = scattering.image.height;
      }
    },
    featureAnchor(id, kind) {
      const record = records.get(id);
      if (kind === 'uranus-polar-hood' && record && focus === id) {
        const hemi = record.uniforms.uSurfaceSun.value.y >= -0.05 ? 1 : -1;
        const poleDir = new THREE.Vector3(0, hemi, 0);
        const local = shapeSurfacePoint(record.body, poleDir);
        return {
          point: local.clone().multiplyScalar(1.017),
          viewDirection: new THREE.Vector3(0.18, hemi * 0.96, 0.20).normalize(),
          extent: 1.04,
        };
      }
      if (!enabled || focus !== id || !record?.detailReady) return null;
      if (kind === 'europa-plumes' && record.volatile) {
        const life = (record.time - record.eventStart) / activityProfiles.europa.duration;
        const { height } = candidatePlumeStage(life, Boolean(record.body.physicalAvailable));
        if (!height || life > 0.96) return null;
        const { point, normal, length } = record.volatile;
        const direction = plumeViewDirection(normal).addScaledVector(normal, -0.30).normalize();
        return { point: point.clone().addScaledVector(normal, length * height * 0.26),
          viewDirection: direction, extent: 1 };
      }
      const progress = record.uniforms.uActivityProgress.value;
      const strength = record.uniforms.uActivityEvent.value;
      let point;
      if (kind === 'sunspot-group' && record.lastSunDate != null) {
        return primarySunspotAnchor(record.lastSunDate);
      }
      if (kind === 'earth-aurora' && record.earthAurora) {
        return earthAuroraAnchor(record.uniforms.uSurfaceSun.value, record.uniforms.uActivityEvent.value);
      }
      if (kind === 'auroral-ovals' && record.ganymedeAurora) {
        return ganymedeAuroraAnchor(record.lastAuroraDate ?? Date.now(), record.ganymedeAurora.uniforms.uSunLocal.value);
      }
      if (kind === 'mars-dust-storm' && record.marsAtmo?.uMarsDustProgress.value >= 0 && record.marsAtmo.uMarsDustProgress.value < .96) {
        return marsDustStormAnchor(record.marsAtmo.uMarsDustCenter.value.toArray(), record.body);
      }
      if (kind === 'saturn-storm' && record.weather?.uSaturnProgress.value >= 0 && record.weather.uSaturnProgress.value < .98) {
        const local = shapeSurfacePoint(record.body, uvDirection(record.weather.uSaturnStorm.value.toArray()));
        return { point: local.clone().multiplyScalar(1.017), viewDirection: shapeSurfaceNormal(record.body, local.clone()), extent: 1 };
      }
      if (kind === 'uranus-storm' && record.weather?.uUranusProgress.value >= 0 && record.weather.uUranusProgress.value < .96) {
        const local = shapeSurfacePoint(record.body, uvDirection(record.weather.uUranusStorm.value.toArray()));
        return { point: local.clone().multiplyScalar(1.017), viewDirection: shapeSurfaceNormal(record.body, local.clone()), extent: 1 };
      }
      if (kind === 'neptune-vortex' && record.weather?.uNeptuneProgress.value >= 0 && record.weather.uNeptuneProgress.value < .96) {
        const local = shapeSurfacePoint(record.body, uvDirection(record.weather.uNeptuneSpot.value.toArray()));
        return { point: local.clone().multiplyScalar(1.017), viewDirection: shapeSurfaceNormal(record.body, local.clone()), extent: 1 };
      }
      if (kind === 'prominence' && record.prominenceAnchor) {
        const anchor = record.prominenceAnchor;
        const life = .28 + .72 * THREE.MathUtils.smoothstep(Math.sin(record.time * .14 + anchor.phase), -.8, .85);
        point = anchor.point.clone().addScaledVector(anchor.point.clone().normalize(), (life - .5) * .045 + strength * .03);
      } else if (kind === 'solar-eruption' && progress > .03 && progress < .97) {
        const axis = record.eruptionAxis || solarEruptionAxis;
        point = axis.clone().multiplyScalar(1.02 + Math.max(progress - .08, 0) * 1.45);
      } else if (kind === 'volcanic-plume' && strength > .06) {
        point = (record.plumeAnchorAxis || volcanicAxis).clone().multiplyScalar(1.002 + .13 * (.65 + strength * .7));
      } else if (kind === 'ice-plume') {
        point = (record.plumeAnchorAxis || icePlumeAxis).clone().multiplyScalar(1.002 + .24 * (.65 + strength * .7));
      }
      return point ? { point, viewDirection: plumeViewDirection(point) } : null;
    },
    earthCloudTexture: () => records.get("earth").uniforms.uCloudTexture.value,
    setEarthClouds({ enabled, available, previous, next, mix }) {
      const uniforms = records.get("earth").uniforms;
      uniforms.uObservedClouds.value = enabled ? 1 : 0;
      uniforms.uObservedCloudAvailable.value = available ? 1 : 0;
      uniforms.uObservedCloudPrevious.value = previous;
      uniforms.uObservedCloudNext.value = next;
      uniforms.uObservedCloudBlend.value = mix;
    },
    updateLighting({ nightLights, shadows }, cameraWorld = null) {
      for (const id of ["earth", "saturn", "mars", "ganymede", "jupiter", "uranus"]) {
        const record = records.get(id);
        if (!record) continue;
        const body = record.body;
        body.root.updateWorldMatrix(true, true);
        const sun = body.sunDirection;
        record.uniforms.uSunAngularRadius.value = body.sunAngularRadius;
        body.mesh.getWorldQuaternion(surfaceRotation);
        record.uniforms.uSurfaceSun.value
          .copy(sun)
          .applyQuaternion(surfaceRotation.clone().invert());
        if (record.marsPolar) {
          record.marsPolar.uMarsSunLocal.value.copy(record.uniforms.uSurfaceSun.value).normalize();
        }
        if (record.marsAtmo) {
          record.marsAtmo.uMarsAtmoSunLocal.value.copy(record.uniforms.uSurfaceSun.value).normalize();
        }
        if (record.ganymedeAurora) {
          record.ganymedeAurora.uniforms.uSunLocal.value.copy(record.uniforms.uSurfaceSun.value).normalize();
        }
        if (record.earthAurora) {
          record.earthAurora.update({
            sunLocal: record.uniforms.uSurfaceSun.value,
            enabled: enabled && focus === 'earth',
          });
        }
        if (id === 'saturn' && record.weather?.uSaturnSunLocal) {
          record.weather.uSaturnSunLocal.value.copy(record.uniforms.uSurfaceSun.value).normalize();
        }
        if (id === 'jupiter' && record.weather?.uJupiterSunLocal) {
          record.weather.uJupiterSunLocal.value.copy(record.uniforms.uSurfaceSun.value).normalize();
        }
        if (id === 'uranus' && record.weather?.uUranusSunLocal) {
          record.weather.uUranusSunLocal.value.copy(record.uniforms.uSurfaceSun.value).normalize();
        }
        if (record.surfaceAerial) {
          record.surfaceAerial.uSurfAtmoSunLocal.value.copy(record.uniforms.uSurfaceSun.value).normalize();
        }
        record.uniforms.uNightEnabled.value =
          nightLights && body.nightMap ? 1 : 0;
        record.uniforms.uShadowEnabled.value = shadows ? 1 : 0;
        if (body.clouds) {
          body.clouds
            .getWorldQuaternion(cloudRotation)
            .invert()
            .multiply(surfaceRotation);
          rotationMatrix.makeRotationFromQuaternion(cloudRotation);
          record.uniforms.uSurfaceToCloud.value.setFromMatrix4(rotationMatrix);
          record.uniforms.uCloudVisible.value = body.clouds.visible ? 1 : 0;
        }
        if (body.ring) {
          body.ring.getWorldQuaternion(cloudRotation).invert();
          record.uniforms.uRingSun.value
            .copy(sun)
            .applyQuaternion(cloudRotation);
          if (cameraWorld) {
            // Camera in the ring's own frame, for the view angle through the slab.
            body.ring.updateWorldMatrix(true, false);
            ringCamera
              .copy(cameraWorld)
              .applyMatrix4(inverseRingMatrix.copy(body.ring.matrixWorld).invert());
            record.uniforms.uRingCamera.value.copy(ringCamera);
            const displayGap = record.uniforms.uKeelerDisplayGap.value;
            displayGap.set(0, 0, 0, 0);
            const moon = id === 'saturn' && focus === 'daphnis' ? objects.get('daphnis') : null;
            if (moon?.physicalAvailable) {
              const fade = 1 - THREE.MathUtils.smoothstep(cameraWorld.distanceTo(moon.root.position) / moon.radius, 13, 37);
              ringCamera.copy(moon.root.position).applyMatrix4(inverseRingMatrix);
              const unit = moon.radius / body.radius;
              displayGap.set(ringCamera.x, ringCamera.y, fade * 4.55 * unit, unit);
            }
          }
        }
      }
    },
    trigger,
    setFocus,
    eventViewDirection(id) {
      if (id === "sun") {
        const record = records.get("sun");
        if (!record) return null;
        const mesh = record.body.mesh;
        mesh.updateWorldMatrix(true, false);
        const axis = record.eruptionAxis || solarEruptionAxis;
        return plumeViewDirection(axis).transformDirection(mesh.matrixWorld).normalize();
      }
      if (activityProfiles[id].illumination) {
        const body = records.get(id).body;
        const sunlight = body.sunDirection;
        const north = new THREE.Vector3(0, 1, 0);
        // Observe the terminator by moving the camera, never by moving the light.
        return new THREE.Vector3().crossVectors(sunlight, north).normalize()
          .addScaledVector(sunlight, .2).addScaledVector(north, .12).normalize();
      }
      if (id === "ganymede") {
        const record = records.get("ganymede");
        if (!record) return null;
        const mesh = record.body.mesh;
        mesh.updateWorldMatrix(true, false);
        const anchor = ganymedeAuroraAnchor(
          record.lastAuroraDate ?? Date.now(),
          record.ganymedeAurora?.uniforms.uSunLocal.value,
        );
        return anchor.viewDirection.clone().transformDirection(mesh.matrixWorld).normalize();
      }
      if (id === "enceladus" || id === "io") {
        const mesh = records.get(id).body.mesh;
        mesh.updateWorldMatrix(true, false);
        return new THREE.Vector3(
          ...(id === "enceladus" ? [0.2, -0.24, 1] : [0.8, 0.15, 0.6]),
        ).transformDirection(mesh.matrixWorld);
      }
      const record = records.get(id);
      const uv = id === "uranus" && record?.weather?.uUranusProgress.value >= 0
        ? record.weather.uUranusStorm.value.toArray()
        : id === "mars" && record?.marsAtmo
          ? (record.marsAtmo.uMarsDustProgress.value >= 0
              ? record.marsAtmo.uMarsDustCenter.value.toArray()
              : marsDustStormOrigin(record.eventCount, record.lastMarsLs ?? 255, record.uniforms.uSurfaceSun.value).uv)
          : {
              venus: [0.22, 0.55],
              earth: EARTH_STORM_UV,
              mars: [0.225, 0.46],
              jupiter: [0.366, 0.383],
              uranus: [0.24, 0.72],
              // The dark oval baked into the texture, measured on 2k_neptune.jpg.
              neptune: [0.563, 0.409],
            }[id];
      if (!uv) return null;
      const mesh = record.body.clouds || record.body.mesh;
      mesh.updateWorldMatrix(true, false);
      const phi = uv[0] * TAU;
      const theta = (1 - uv[1]) * Math.PI;
      return new THREE.Vector3(
        -Math.cos(phi) * Math.sin(theta),
        Math.cos(theta),
        Math.sin(phi) * Math.sin(theta),
      ).transformDirection(mesh.matrixWorld);
    },
    setSolarFilter(mode) {
      const sun = records.get("sun");
      if (!sun) return "continuum";
      const normalized = mode === "halpha" ? "halpha" : "continuum";
      sun.solarFilterMode = normalized;
      sun.uniforms.uSolarFilter.value = normalized === "halpha" ? 1 : 0;
      return normalized;
    },
    solarFilter() {
      return records.get("sun")?.solarFilterMode || "continuum";
    },
    solarState() {
      const sun = records.get("sun");
      if (!sun) return null;
      return {
        activityTime: sun.uniforms.uActivityTime,
        activityEvent: sun.uniforms.uActivityEvent,
        solarFilter: sun.uniforms.uSolarFilter,
        solarCycle: sun.solarCycle ?? 0.5,
        filterMode: sun.solarFilterMode || "continuum",
      };
    },
    setEnabled(value) {
      enabled = value;
      if (!enabled) {
        const europa = records.get('europa');
        if (europa?.volatile) {
          europa.eventStart = -1000;
          europa.volatile.mesh.visible = false;
        }
        const sun = records.get('sun');
        if (sun) {
          sun.eventStart = -1000;
          sun.uniforms.uActivityProgress.value = -1;
          sun.uniforms.uActivityEvent.value = 0;
        }
        const saturn = records.get('saturn');
        if (saturn?.weather) {
          saturn.eventStart = -1000;
          saturn.weather.uSaturnProgress.value = -1;
        }
        const venus = records.get('venus');
        if (venus?.weather) {
          venus.eventStart = -1000;
          venus.weather.uVenusProgress.value = -1;
        }
        const jupiter = records.get('jupiter');
        if (jupiter?.weather) {
          jupiter.eventStart = -1000;
          jupiter.weather.uJupiterProgress.value = -1;
          jupiter.weather.uJupiterEnabled.value = 0;
          jupiter.weather.uJupiterLightningEnabled.value = 0;
        }
        const uranus = records.get('uranus');
        if (uranus?.weather) {
          uranus.eventStart = -1000;
          uranus.weather.uUranusProgress.value = -1;
          uranus.weather.uUranusEnabled.value = 0;
        }
        const earth = records.get('earth');
        if (earth?.earthAurora) {
          earth.earthAurora.update({ enabled: false });
        }
        const neptune = records.get('neptune');
        if (neptune?.weather) {
          neptune.eventStart = -1000;
          neptune.weather.uNeptuneProgress.value = -1;
        }
        const mars = records.get('mars');
        if (mars?.marsAtmo) {
          mars.eventStart = -1000;
          mars.marsAtmo.uMarsDustProgress.value = -1;
          mars.marsAtmo.uMarsDustEvent.value = 0;
          mars.marsAtmo.uMarsAtmoEnabled.value = 0;
        }
      }
    },
    setRate(value) {
      rate = THREE.MathUtils.clamp(value, 0.5, 4);
    },
    status() {
      const record = records.get(focus);
      if (!record) return null;
      const event = record.uniforms.uActivityProgress.value >= 0;
      return {
        enabled,
        rate,
        event,
        label: !enabled
          ? "活动已关闭"
          : focus === "venus" && !record.body.layerVisible
            ? "雷达地表"
            : event
              ? activityProfiles[focus].active
              : activityProfiles[focus].idle,
      };
    },
    snapshot() {
      return {
        enabled,
        rate,
        focus,
        mobile,
        bodies: [...records].map(([id, r]) => ({
          id,
          time: r.time,
          detail: r.uniforms.uActivityDetail.value,
          event: r.uniforms.uActivityEvent.value,
          eventProgress: r.uniforms.uActivityProgress.value,
          eventCount: r.eventCount,
          ...(r.volatile ? { volatile: { visible: r.volatile.mesh.visible, strength: r.volatile.strength,
            altitudeSine: r.volatile.altitudeSine, time: r.time } } : {}),
          ...(id === 'saturn' && r.weather ? { weather: { time: r.weather.uSaturnTime.value, progress: r.weather.uSaturnProgress.value,
            stormUv: r.weather.uSaturnStorm.value.toArray(),
            northPoleReady: r.weather.uSaturnNorthSpringReady.value > 0.5 && r.weather.uSaturnNorthSummerReady.value > 0.5,
            northSpringReady: r.weather.uSaturnNorthSpringReady.value > 0.5,
            northSummerReady: r.weather.uSaturnNorthSummerReady.value > 0.5,
            subsolarSinLat: Number(r.weather.uSaturnSunLocal.value.y.toFixed(4)) } } : {}),
          ...(id === 'venus' && r.weather ? { weather: { time: r.weather.uVenusTime.value, progress: r.weather.uVenusProgress.value,
            cloudVisible: r.weather.uVenusCloudVisible.value } } : {}),
          ...(id === 'jupiter' && r.weather ? { weather: { time: r.weather.uJupiterTime.value, progress: r.weather.uJupiterProgress.value,
            activity: r.weather.uJupiterActivity.value, lightningEnabled: r.weather.uJupiterLightningEnabled.value,
            northPoleReady: r.weather.uJupiterNorthPoleReady.value > 0.5,
            southPoleReady: r.weather.uJupiterSouthPoleReady.value > 0.5 } } : {}),
          ...(id === 'uranus' && r.weather ? { weather: { time: r.weather.uUranusTime.value, progress: r.weather.uUranusProgress.value,
            activity: r.weather.uUranusActivity.value, stormUv: r.weather.uUranusStorm.value.toArray(),
            subsolarSinLat: Number(r.weather.uUranusSunLocal.value.y.toFixed(4)) } } : {}),
          ...(id === 'neptune' && r.weather ? { weather: { time: r.weather.uNeptuneTime.value, progress: r.weather.uNeptuneProgress.value,
            activity: r.weather.uNeptuneActivity.value, spotUv: r.weather.uNeptuneSpot.value.toArray() } } : {}),
          ...(id === 'earth' && r.earthAurora ? { earthAurora: {
            enabled: r.earthAurora.uniforms.uAuroraEnabled.value > 0.5,
            midnightAzRad: Number(r.earthAurora.state().midnightAzRad.toFixed(3)),
            poleLatDeg: r.earthAurora.state().poleLatDeg,
            poleLonDeg: r.earthAurora.state().poleLonDeg,
          } } : {}),
          ...(id === 'sun' && r.sunspots ? {
            solarFilter: r.solarFilterMode || 'continuum',
            solarCycle: Number((r.solarCycle ?? 0.5).toFixed(3)),
            sunspots: { count: r.sunspots.uSunspotCount.value,
            groups: (r.activeSunspots || []).map((g) => ({
              slot: g.slot,
              latitudeDeg: Number(g.latitudeDeg.toFixed(2)),
              longitudeDeg: Number(g.longitudeDeg.toFixed(2)),
              periodDays: Number(g.rotationPeriodDays.toFixed(2)),
              strength: Number(g.strength.toFixed(3)),
            })) } } : {}),
          ...(id === 'mars' && r.marsPolar ? { marsPolar: {
            northLatitude: Number(r.marsPolar.uMarsFrostNorth.value.toFixed(2)),
            southLatitude: Number(r.marsPolar.uMarsFrostSouth.value.toFixed(2)),
          } } : {}),
          ...(id === 'mars' && r.marsAtmo ? { marsAtmosphere: {
            solarLongitude: Number((r.lastMarsLs ?? 0).toFixed(1)),
            aphelionCloud: Number(r.marsAtmo.uMarsAphelionCloud.value.toFixed(3)),
            dustSeason: Number(r.marsAtmo.uMarsDustSeason.value.toFixed(3)),
            dustEvent: Number(r.marsAtmo.uMarsDustEvent.value.toFixed(3)),
            dustProgress: Number(r.marsAtmo.uMarsDustProgress.value.toFixed(3)),
            dustCenter: r.marsAtmo.uMarsDustCenter.value.toArray().map((n) => Number(n.toFixed(4))),
            limbShellAttached: Boolean(r.marsAtmoShell?.mesh?.parent),
          } } : {}),
          ...(id === 'ganymede' && r.ganymedeAurora ? { ganymedeAurora: {
            phase: Number(r.ganymedeAurora.state().phase.toFixed(3)),
            rockDeg: Number(r.ganymedeAurora.state().rockDeg.toFixed(2)),
            strength: Number(r.ganymedeAurora.state().strength.toFixed(3)),
          } } : {}),
          sunDirection: r.uniforms.uSurfaceSun.value.toArray(),
          cloudTransform: r.uniforms.uSurfaceToCloud.value.toArray(),
          observedClouds: r.uniforms.uObservedClouds.value,
          observedCloudBlend: r.uniforms.uObservedCloudBlend.value,
          nightEnabled: r.uniforms.uNightEnabled.value,
          shadowsEnabled: r.uniforms.uShadowEnabled.value,
          detailReady: r.detailReady,
          extraCount: r.extras.length,
          visibleExtras: r.extras.filter((extra) => extra.visible).length,
          particleCount: r.particles.reduce(
            (count, p) =>
              count + (p.mesh.visible ? p.mesh.geometry.drawRange.count : 0),
            0,
          ),
        })),
      };
    },
    dispose() {
      ringOpticalDepth.dispose();
      ringScattering?.dispose();
      for (const record of records.values())
        for (const extra of record.extras) {
          extra.traverse((child) => {
            child.geometry?.dispose();
            child.material?.dispose();
          });
          extra.removeFromParent();
        }
    },
  };
}
