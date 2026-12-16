import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Vector3 } from 'three';
import { decodeEphemeris, evaluateEphemeris } from '../solar-system/src/physics/ephemeris.js';
import { physicalTime } from '../solar-system/src/physics/time.js';
import { orbitalElements } from '../solar-system/src/physics/kepler.js';

const root = new URL('../public/ephemeris/', import.meta.url);
const GM = { sun:1.3271244004127942e11, jupiter:1.2668653190000000e8, saturn:3.793120623436167e7,
  uranus:5.793951256527211e6, neptune:6.835103145462294e6,
  mimas:2.50349, enceladus:7.210366688598896, tethys:41.21352885489587, dione:73.1146, rhea:153.9426, titan:8978.137095521046, hyperion:0.370,
  iapetus:120.5151060137642, pan:0.00033,
  amalthea:0.14, metis:0.0024,
  ariel:83.4634, umbriel:85.09338094489388, titania:226.9437, oberon:205.3234, miranda:4.3195168992321, triton:1428.495462910464, proteus:2.5,
  pluto:869.6138177608748, charon:105.8799888601881,
  ceres:62.628888644409933, vesta:17.288245, haumea:267.4,
  marsSystem:42828.3758157561 };
const result = { source:'JPL SAT441 / SAT415 / JUP365 / URA184 / NEP098 / PLU060 / MAR099 yearly polynomial bundles and Horizons-generated Ceres/Vesta/Haumea bundles; see public/ephemeris/manifest.json',
  gmSource:'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/gm_de440.tpc',
  frame:'J2000', units:'km, s', timescale:'TDB', derivative:'central difference at ±1 second',
  limitations:'Only outside each system\'s published year span (1900–2100; Pan 1950–2049): two-body extrapolation from the nearest range boundary; no perturbations, secular evolution or accuracy guarantee.',
  binaryPlutoFraction:GM.charon / (GM.pluto + GM.charon), anchors:{}, panAnchors:{}, bennuAnchors:{} };
for (const [boundary,date] of [['first','1900-01-01T00:00:00Z'],['last','2101-01-01T00:00:00Z']]) {
  const epoch = physicalTime(new Date(date)).tdbSeconds, year = boundary === 'first' ? 1900 : 2100;
  const bundles = {}, hashes = {};
  for (const system of ['saturn','uranus','neptune','proteus','jupiter','pluto','ceres','vesta','haumea','phobos','comet-67p']) {
    const bytes = await readFile(new URL(`${system}/${year}.bin`,root));
    hashes[system] = createHash('sha256').update(bytes).digest('hex');
    bundles[system] = decodeEphemeris(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  }
  const vector = (system,target,center,t) => new Vector3().fromArray(evaluateEphemeris(bundles[system],target,center,t));
  const relative = (system,target,parent,center) => t => vector(system,target,center,t).sub(vector(system,parent,center,t));
  const tracks = {
    mimas:[relative('saturn',601,699,6),GM.saturn+GM.mimas],
    enceladus:[relative('saturn',602,699,6),GM.saturn+GM.enceladus],
    tethys:[relative('saturn',603,699,6),GM.saturn+GM.tethys],
    dione:[relative('saturn',604,699,6),GM.saturn+GM.dione],
    rhea:[relative('saturn',605,699,6),GM.saturn+GM.rhea],
    titan:[relative('saturn',606,699,6),GM.saturn+GM.titan],
    hyperion:[relative('saturn',607,699,6),GM.saturn+GM.hyperion],
    iapetus:[relative('saturn',608,699,6),GM.saturn+GM.iapetus],
    amalthea:[relative('jupiter',505,599,5),GM.jupiter+GM.amalthea],
    metis:[relative('jupiter',516,599,5),GM.jupiter+GM.metis],
    ariel:[relative('uranus',701,799,7),GM.uranus+GM.ariel],
    umbriel:[relative('uranus',702,799,7),GM.uranus+GM.umbriel],
    titania:[relative('uranus',703,799,7),GM.uranus+GM.titania],
    oberon:[relative('uranus',704,799,7),GM.uranus+GM.oberon],
    miranda:[relative('uranus',705,799,7),GM.uranus+GM.miranda],
    triton:[relative('neptune',801,899,8),GM.neptune+GM.triton],
    proteus:[relative('proteus',808,899,8),GM.neptune+GM.proteus],
    charon:[relative('pluto',901,999,9),GM.pluto+GM.charon],
    plutoBarycenter:[relative('pluto',9,10,0),GM.sun+GM.pluto+GM.charon],
    ceres:[t=>vector('ceres',20000001,10,t),GM.sun+GM.ceres],
    vesta:[t=>vector('vesta',20000004,10,t),GM.sun+GM.vesta],
    haumea:[t=>vector('haumea',20136108,10,t),GM.sun+GM.haumea],
    'comet-67p':[t=>vector('comet-67p',1000012,10,t),GM.sun],
    phobos:[relative('phobos',401,499,4),GM.marsSystem],
    deimos:[relative('phobos',402,499,4),GM.marsSystem],
  };
  const elements = {};
  for (const [id,[position,gm]] of Object.entries(tracks)) {
    const r = position(epoch), v = position(epoch+1).sub(position(epoch-1)).multiplyScalar(.5);
    elements[id] = orbitalElements(r.toArray(),v.toArray(),gm,epoch);
  }
  elements.plutoResidualKm = vector('pluto',999,9,epoch).addScaledVector(tracks.charon[0](epoch),result.binaryPlutoFraction).toArray();
  result.anchors[boundary] = { date, sourceSha256:hashes, elements };
}
for (const [boundary,date,year] of [['first','1950-01-01T00:00:00Z',1950],['last','2050-01-01T00:00:00Z',2049]]) {
  const epoch = physicalTime(new Date(date)).tdbSeconds;
  const bytes = await readFile(new URL(`pan/${year}.bin`,root));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const bundle = decodeEphemeris(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const pos = t => new Vector3().fromArray(evaluateEphemeris(bundle,618,6,t)).sub(new Vector3().fromArray(evaluateEphemeris(bundle,699,6,t)));
  const r = pos(epoch), v = pos(epoch+1).sub(pos(epoch-1)).multiplyScalar(.5);
  result.panAnchors[boundary] = { date, sourceSha256:{pan:hash}, elements:{pan:orbitalElements(r.toArray(),v.toArray(),GM.saturn+GM.pan,epoch)} };
}
for (const [boundary,date,year] of [['first','2016-01-01T00:00:00Z',2016],['last','2023-01-01T00:00:00Z',2022]]) {
  const epoch = physicalTime(new Date(date)).tdbSeconds;
  const bytes = await readFile(new URL(`bennu/${year}.bin`,root));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const bundle = decodeEphemeris(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const pos = t => new Vector3().fromArray(evaluateEphemeris(bundle,2101955,10,t));
  const r = pos(epoch), v = pos(epoch+1).sub(pos(epoch-1)).multiplyScalar(.5);
  result.bennuAnchors[boundary] = {date,sourceSha256:{bennu:hash},elements:{bennu:orbitalElements(r.toArray(),v.toArray(),GM.sun,epoch)}};
}
await writeFile(new URL('../solar-system/src/physics/kepler-anchors.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log('Wrote independently phased two-body anchors at both ephemeris boundaries.');
