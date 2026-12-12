import record from './record.json' with { type: 'json' };

// From the PDS orbital map label: planetocentric equirectangular, east positive.
// A coordinate is a projected rover localization, never a tube location.
export const metersPerPixel = 0.25;
const rad = 3396190 * Math.PI / 180;
export const project = ([lon, lat]) => [
  (lon * rad * Math.cos(18.4663 * Math.PI / 180) - 4351988) / metersPerPixel,
  (1093915 - lat * rad) / metersPerPixel,
];

export const route = record.route.map(drive => ({...drive, points:drive.path.map(project)}));

// Digitized centers of the labeled white circles in PIA25682 (998 × 777).
// Image pixels only. The two map frames must never share a coordinate system.
const circles = [[278,565],[320,640],[447,543],[469,470],[539,512],
  [580,451],[623,509],[737,319],[802,298],[701,100]];

// Herd et al. (2025), table 1, and the NASA WATSON descriptions; see README.
const notes = [
  ['火成岩','第一支管里的岩芯取自坑底 Issole 露头。配对岩芯 Robine 留在车上。'],
  ['沉积岩','这块细粒岩芯取自古三角洲前缘的 Amalik 露头，那里能看见水平层理。'],
  ['表土','这次收集的不是一整根岩芯，而是风堆沙脊中大小不一的松散颗粒。'],
  ['大气','钻取时岩石碎散，管中没有完整岩芯。封存下来的却是一管火星空气。'],
  ['火成岩','这支与第 1 支都取自 Séítah 岩层，却来自更深入这片岩层的 Brac 露头。'],
  ['火成岩','取自山脊上的 Rochette 岩块。这是毅力号首次成功取得并封存的岩芯。'],
  ['沉积岩','出自 Wildcat Ridge 的细粒沉积岩。这里的岩层很薄，近乎水平。'],
  ['沉积岩','同在古三角洲前缘，Skinner Ridge 的这段岩芯颗粒比第 7 支更粗。'],
  ['火成岩','与第 6 支同属 Máaz 岩层。它和配对的 Hahonih 岩芯取自同一块岩石。'],
  ['见证管','最后一支不装岩芯。管内材料能捕捉污染物，帮助识别从地球带去的杂质。'],
];
export const samples = record.samples.map((sample,i) => ({
  ...sample, number:i+1, point:project([sample.lon,sample.lat]),
  circle:circles[i], kind:notes[i][0], note:notes[i][1],
}));

export const firstSol = samples[0].sol;
export const lastSol = route.at(-1).sol;
export const clamp = (x,low,high) => Math.max(low,Math.min(high,x));

// Slider positions are mission-day records. Never interpolate an invented
// position for a drop, or include the pre-depot approach and later departure.
export function atSol(day) {
  const sol = clamp(Math.round(day),firstSol,lastSol);
  const sample = samples.findLast(s=>s.sol<=sol);
  const drive = route.findLast(d=>d.sol<=sol);
  const next = samples[sample.number];
  const status = sol===lastSol ? '停车回望十支样本管'
    : sol===sample.sol ? `第 ${sample.number} 支样本管落地`
    : !next ? '十支样本管已经就位'
    : drive.drive===next.drive ? `已抵达第 ${next.number} 站，等待投管`
    : drive.drive!==sample.drive ? `前往第 ${next.number} 站，途中停靠`
    : `停在第 ${sample.number} 站`;
  return {sol, sample, drive, status};
}
export const mapFrames = {
  route: {w:720,h:800,asset:'orbital', bounds:[316,370,524,598]},
  tube: {w:998,h:777,asset:'deployment', bounds:[229,51,853,686]},
};
