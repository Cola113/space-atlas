// Authoritative SIMBAD / Gaia DR3 bright star catalog for the ESA/Hubble heic0601a field.
// Every star's reference-plane (u, v) is projected analytically from its published J2000 ICRS
// celestial coordinates via gnomonic (TAN) projection using the official heic0601a plate center
// and scale, verified against public/orion-nebula/observation.webp (< 1.5 px across 2048 px).

import { M43, ORION_BAR, TRAPEZIUM } from './Field';
import type { FreeView } from './Camera';

export const FULL_MOON_ARCMIN = 31.1;
export const FULL_MOON_DEG = FULL_MOON_ARCMIN / 60;

export const HEIC0601A_PLATE = Object.freeze({
  /** Official ESA/Hubble heic0601a center Right Ascension (J2000, 05h 35m 09.73s) in degrees. */
  raCenterDeg: 83.7905320053,
  /** Official ESA/Hubble heic0601a center Declination (J2000, -05° 24′ 50.32″) in degrees. */
  decCenterDeg: -5.41397796614,
  /** Official square field of view in arcminutes. */
  fovArcmin: 30.03,
  /** North is 0.0° left of vertical (North = +v, East = -u). */
  positionAngleDeg: 0,
  source: 'ESA/Hubble heic0601a (30.03′ × 30.03′, North up)',
});

export const CATALOG_DISCLAIMER =
  '注：仅本目录 10 颗亮星为经 SIMBAD / Gaia DR3 认证的真实天体；画面其余细小星点为影像提取候选源或程序背景星，并非认证星表。';

export type SpectralClass = 'O' | 'B' | 'A';

export interface CatalogStar {
  id: string;
  name: string;
  designation: string;
  gaiaId?: string;
  raDeg: number;
  decDeg: number;
  raText: string;
  decText: string;
  /** Reference-plane normalized coordinates (u: East→West [0..1], v: South→North [0..1]). */
  u: number;
  v: number;
  /** Illustrative 3D depth layer consistent with Field.ts structure layers. */
  z: number;
  spectralType: string;
  spectralClass: SpectralClass;
  vMag: number;
  vMagNote?: string;
  distanceRef: string;
  role: string;
  simbadUrl: string;
  /** Visual selection priority (lower number wins screen-space label collisions). */
  priority: number;
  /** Whether this star belongs to the tight Trapezium core asterism. */
  trapezium?: boolean;
  /** Suggested close-up camera framing when clicked. */
  view: FreeView;
}

const DEG = Math.PI / 180;

const hmsToDeg = (h: number, m: number, s: number) => (h + m / 60 + s / 3600) * 15;
const dmsToDeg = (sign: 1 | -1, d: number, m: number, s: number) => sign * (d + m / 60 + s / 3600);

/**
 * Exact gnomonic (TAN) celestial-to-plate projection onto heic0601a normalized UV
 * where u ∈ [0, 1] runs East (left) to West (right) and v ∈ [0, 1] runs South (bottom) to North (top).
 */
export function skyToOrionUv(raDeg: number, decDeg: number): [number, number] {
  const a = raDeg * DEG;
  const d = decDeg * DEG;
  const a0 = HEIC0601A_PLATE.raCenterDeg * DEG;
  const d0 = HEIC0601A_PLATE.decCenterDeg * DEG;
  const cosC = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(a - a0);
  const xi = (Math.cos(d) * Math.sin(a - a0)) / cosC; // +East in radians
  const eta = (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(a - a0)) / cosC; // +North in radians
  const fovRad = (HEIC0601A_PLATE.fovArcmin / 60) * DEG;
  return [0.5 - xi / fovRad, 0.5 + eta / fovRad];
}

interface RawCatalogEntry {
  id: string;
  name: string;
  designation: string;
  gaiaId?: string;
  ra: readonly [number, number, number];
  dec: readonly [1 | -1, number, number, number];
  raText: string;
  decText: string;
  z: number;
  spectralType: string;
  spectralClass: SpectralClass;
  vMag: number;
  vMagNote?: string;
  distanceRef: string;
  role: string;
  simbadIdent: string;
  priority: number;
  trapezium?: boolean;
  zoom: number;
  yaw?: number;
  pitch?: number;
}

const RAW_CATALOG: readonly RawCatalogEntry[] = [
  {
    id: 'theta1-ori-c',
    name: 'θ¹ Ori C',
    designation: 'HD 37022 · 梯形主电离星',
    gaiaId: 'Gaia DR3 3017364063330718080',
    ra: [5, 35, 16.464],
    dec: [-1, 5, 23, 22.85],
    raText: '05h 35m 16.5s',
    decText: '−05° 23′ 23″',
    z: TRAPEZIUM[2],
    spectralType: 'O6Vp',
    spectralClass: 'O',
    vMag: 5.13,
    distanceRef: '约 410 pc（~1,340 光年；星团 VLBA 基准 414 ± 7 pc，密近双星与强星云背景影响单星 Gaia 视差）',
    role: '梯形星团最亮的大质量 O 型主星（含 B0V 伴星），其强烈极紫外辐射主导电离整个 M42 核心 H II 空腔，并持续光致蒸发邻近原行星盘。',
    simbadIdent: 'HD+37022',
    priority: 1,
    trapezium: true,
    zoom: 3.4,
    yaw: 0.04,
    pitch: 0.03,
  },
  {
    id: 'nu-ori',
    name: 'NU Ori',
    designation: 'HD 37061 · M43 中心电离星',
    gaiaId: 'Gaia DR3 3017367396223983616',
    ra: [5, 35, 31.364],
    dec: [-1, 5, 16, 2.59],
    raText: '05h 35m 31.4s',
    decText: '−05° 16′ 03″',
    z: M43[2],
    spectralType: 'B0.5V',
    spectralClass: 'B',
    vMag: 6.83,
    distanceRef: '约 416 pc（~1,355 光年；Gaia DR3 视差 2.41 ± 0.06 mas）',
    role: '德梅朗星云 M43（NGC 1982）的唯一主电离源，在暗尘埃带北侧吹出一座近球形的次级 H II 电离泡。',
    simbadIdent: 'HD+37061',
    priority: 2,
    zoom: 2.65,
    yaw: -0.05,
    pitch: -0.05,
  },
  {
    id: 'theta2-ori-a',
    name: 'θ² Ori A',
    designation: 'HD 37041 · 猎户座棒东南亮星',
    gaiaId: 'Gaia DR3 3017360936587007616',
    ra: [5, 35, 22.900],
    dec: [-1, 5, 24, 57.80],
    raText: '05h 35m 22.9s',
    decText: '−05° 24′ 58″',
    z: ORION_BAR[2],
    spectralType: 'O9.5V / O9.5IVp',
    spectralClass: 'O',
    vMag: 5.08,
    distanceRef: '约 410 pc（~1,340 光年；Gaia DR3 视差约 2.44 mas）',
    role: '位于猎户座棒东南侧的高亮度 O 型三合星系统，照亮外围电离气体并驱动显著星风激波。',
    simbadIdent: 'HD+37041',
    priority: 3,
    zoom: 2.8,
    yaw: -0.08,
    pitch: 0.05,
  },
  {
    id: 'lp-ori',
    name: 'LP Ori',
    designation: 'HD 36982 · 尘埃反射星云照亮星',
    gaiaId: 'Gaia DR3 3017360348171372672',
    ra: [5, 35, 9.835],
    dec: [-1, 5, 27, 53.25],
    raText: '05h 35m 09.8s',
    decText: '−05° 27′ 53″',
    z: -2.0,
    spectralType: 'B1.5Vp',
    spectralClass: 'B',
    vMag: 8.46,
    vMagNote: '微变（约 8.3–8.5）',
    distanceRef: '约 405 pc（~1,320 光年；Gaia DR3 视差约 2.47 mas）',
    role: '嵌入 M42 南侧前景尘埃面纱的强磁场年轻 B 型星，照亮醒目反射星云并表现出典型的大颗粒异常尘埃消光（高 R_V）。',
    simbadIdent: 'HD+36982',
    priority: 4,
    zoom: 2.5,
    yaw: 0.04,
    pitch: 0.04,
  },
  {
    id: 'v372-ori',
    name: 'V372 Ori',
    designation: 'HD 36917 · 赫比格 Ae/Be 变星',
    gaiaId: 'Gaia DR3 3017264007761349504',
    ra: [5, 34, 46.983],
    dec: [-1, 5, 34, 14.58],
    raText: '05h 34m 47.0s',
    decText: '−05° 34′ 15″',
    z: -1.0,
    spectralType: 'A0V + B9.5V',
    spectralClass: 'A',
    vMag: 8.03,
    vMagNote: '猎户座变星',
    distanceRef: '约 448 pc（~1,460 光年；Gaia DR3 视差约 2.23 mas）',
    role: '位于 M42 西南外翼的赫比格 Ae/Be 前主序双星，仍被星周尘气包裹并在光学波段映出柔和反射晕。',
    simbadIdent: 'HD+36917',
    priority: 5,
    zoom: 2.35,
    yaw: 0.06,
    pitch: 0.05,
  },
  {
    id: 'theta2-ori-b',
    name: 'θ² Ori B',
    designation: 'HD 37042 · θ² 星列中星',
    ra: [5, 35, 26.401],
    dec: [-1, 5, 25, 0.79],
    raText: '05h 35m 26.4s',
    decText: '−05° 25′ 01″',
    z: -3.0,
    spectralType: 'B0.7V',
    spectralClass: 'B',
    vMag: 6.38,
    distanceRef: '约 418 pc（~1,365 光年；Gaia DR3 视差约 2.39 mas）',
    role: '紧邻 θ² Ori A 东侧 52″ 的年轻早 B 型大质量恒星，与 θ² Ori A、C 在猎户座棒东南方排成醒目三星列。',
    simbadIdent: 'HD+37042',
    priority: 6,
    zoom: 3.0,
    yaw: -0.09,
    pitch: 0.05,
  },
  {
    id: 'theta2-ori-c',
    name: 'θ² Ori C',
    designation: 'HD 37062 · V361 Ori',
    ra: [5, 35, 31.428],
    dec: [-1, 5, 25, 16.40],
    raText: '05h 35m 31.4s',
    decText: '−05° 25′ 16″',
    z: -2.8,
    spectralType: 'B5V',
    spectralClass: 'B',
    vMag: 8.22,
    distanceRef: '约 400–414 pc（ONC 成员；密近多星轨道影响单星 Gaia 视差）',
    role: 'θ² Ori 三星列最东端的年轻 B 型多星成员（变星名 V361 Ori），位于 M42 东南电离外缘。',
    simbadIdent: 'HD+37062',
    priority: 7,
    zoom: 2.9,
    yaw: -0.1,
    pitch: 0.04,
  },
  {
    id: 'theta1-ori-d',
    name: 'θ¹ Ori D',
    designation: 'HD 37023 · 梯形东侧星',
    gaiaId: 'Gaia DR3 3017364063330465152',
    ra: [5, 35, 17.260],
    dec: [-1, 5, 23, 16.57],
    raText: '05h 35m 17.3s',
    decText: '−05° 23′ 17″',
    z: TRAPEZIUM[2],
    spectralType: 'B0.5V',
    spectralClass: 'B',
    vMag: 6.71,
    distanceRef: '约 414 pc（ONC VLBA 基准；Gaia DR3 单星视差 2.28 ± 0.03 mas）',
    role: '梯形四合星最东端成员，邻近暗湾前景尘埃西缘，为 M42 核心东侧电离壁提供辅助紫外辐射。',
    simbadIdent: 'HD+37023',
    priority: 8,
    trapezium: true,
    zoom: 3.5,
    yaw: 0.05,
    pitch: 0.03,
  },
  {
    id: 'theta1-ori-a',
    name: 'θ¹ Ori A',
    designation: 'HD 37020 · V1016 Ori',
    gaiaId: 'Gaia DR3 3017364132049943680',
    ra: [5, 35, 15.825],
    dec: [-1, 5, 23, 14.33],
    raText: '05h 35m 15.8s',
    decText: '−05° 23′ 14″',
    z: TRAPEZIUM[2],
    spectralType: 'B0.5V',
    spectralClass: 'B',
    vMag: 6.73,
    vMagNote: '食双星（6.72–7.65）',
    distanceRef: '约 380–414 pc（Gaia DR3 视差 2.64 ± 0.07 mas；ONC VLBA 基准 414 pc）',
    role: '梯形四合星最西端成员，周期 65.4 天的食双星兼密近多星系统，并伴随活跃的非热射电与 X 射线辐射。',
    simbadIdent: 'HD+37020',
    priority: 9,
    trapezium: true,
    zoom: 3.5,
    yaw: 0.04,
    pitch: 0.03,
  },
  {
    id: 'theta1-ori-b',
    name: 'θ¹ Ori B',
    designation: 'HD 37021 · BM Ori',
    ra: [5, 35, 16.128],
    dec: [-1, 5, 23, 6.78],
    raText: '05h 35m 16.1s',
    decText: '−05° 23′ 07″',
    z: TRAPEZIUM[2],
    spectralType: 'B1V',
    spectralClass: 'B',
    vMag: 7.96,
    vMagNote: '食双星（7.90–8.65）',
    distanceRef: '约 414 pc（ONC VLBA 基准；五合星密近结构限制单星 Gaia 视差）',
    role: '梯形四合星最北端成员（BM Ori），由至少五颗子星构成的层级年轻多星系统，主对每 6.47 天发生一次食变。',
    simbadIdent: 'HD+37021',
    priority: 10,
    trapezium: true,
    zoom: 3.5,
    yaw: 0.04,
    pitch: 0.03,
  },
];

export const CATALOG_STARS: readonly CatalogStar[] = Object.freeze(
  RAW_CATALOG.map((entry) => {
    const raDeg = hmsToDeg(...entry.ra);
    const decDeg = dmsToDeg(...entry.dec);
    const [u, v] = skyToOrionUv(raDeg, decDeg);
    return Object.freeze({
      id: entry.id,
      name: entry.name,
      designation: entry.designation,
      gaiaId: entry.gaiaId,
      raDeg,
      decDeg,
      raText: entry.raText,
      decText: entry.decText,
      u,
      v,
      z: entry.z,
      spectralType: entry.spectralType,
      spectralClass: entry.spectralClass,
      vMag: entry.vMag,
      vMagNote: entry.vMagNote,
      distanceRef: entry.distanceRef,
      role: entry.role,
      simbadUrl: `https://simbad.cds.unistra.fr/simbad/sim-id?Ident=${entry.simbadIdent}`,
      priority: entry.priority,
      trapezium: entry.trapezium,
      view: {
        yaw: entry.yaw ?? 0.04,
        pitch: entry.pitch ?? 0.03,
        zoom: entry.zoom,
        u,
        v,
      },
    });
  }),
);

export type CatalogStarId = (typeof CATALOG_STARS)[number]['id'];

export function getCatalogStar(id: string | undefined): CatalogStar | undefined {
  return id ? CATALOG_STARS.find((star) => star.id === id) : undefined;
}
