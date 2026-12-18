// Transit geometry uses the measured TRAPPIST-1 system parameters. Photometry
// uses the median quadratic limb-darkening coefficients fitted to Spitzer
// IRAC channels by Agol et al. (2021), Table 5.
import { AU_KM, EARTH_RADIUS_KM } from './astronomical-units';

export type TransitPlanet = {
  periodDays: number;
  semiMajorAu: number;
  radiusEarth: number;
  eccentricityCosPeriastron?: number;
  eccentricitySinPeriastron?: number;
};
export const TRANSIT_BANDS = Object.freeze([
  { id: 'irac-36', label: 'Spitzer IRAC · 3.6 μm', shortLabel: '3.6 μm', u1: .161, u2: .20 },
  { id: 'irac-45', label: 'Spitzer IRAC · 4.5 μm', shortLabel: '4.5 μm', u1: .218, u2: .021 },
] as const);
export type TransitBandId = typeof TRANSIT_BANDS[number]['id'];
export const DEFAULT_TRANSIT_BAND: TransitBandId = 'irac-36';
export const SPITZER_EXPOSURE_MINUTES = 2.15;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const band = (id: TransitBandId) => TRANSIT_BANDS.find(item => item.id === id) ?? TRANSIT_BANDS[0];

/** Exact unweighted overlap, retained for geometric diagnostics and tests. */
export function overlapArea(r: number, s: number, d: number): number {
  if (![r,s,d].every(Number.isFinite) || r <= 0 || s <= 0 || d < 0) return 0;
  if (d >= r + s) return 0;
  if (d <= Math.abs(r-s)) return Math.PI*Math.min(r,s)**2;
  const triangle = Math.sqrt(Math.max(0,(-d+r+s)*(d+r-s)*(d-r+s)*(d+r+s)));
  const a = Math.atan2(triangle,d*d+r*r-s*s);
  const b = Math.atan2(triangle,d*d+s*s-r*r);
  const area = r*r*(a-Math.sin(2*a)/2)+s*s*(b-Math.sin(2*b)/2);
  return clamp(area,0,Math.PI*Math.min(r,s)**2);
}

/** Specific intensity at a stellar radius, with I(1) normalized to one. */
export function limbDarkenedIntensity(mu: number, bandId: TransitBandId = DEFAULT_TRANSIT_BAND) {
  const { u1, u2 } = band(bandId);
  const x = 1 - clamp(mu, 0, 1);
  return Math.max(0, 1 - u1*x - u2*x*x);
}

/** The area-averaged intensity of a unit-radius stellar disk. */
export function meanStellarIntensity(bandId: TransitBandId = DEFAULT_TRANSIT_BAND) {
  const { u1, u2 } = band(bandId);
  return 1 - u1/3 - u2/6;
}

/** Fraction of a stellar ring at radius r hidden by an opaque planet. */
function hiddenRingFraction(r: number, planetRadius: number, separation: number) {
  if (separation < 1e-12) return r <= planetRadius ? 1 : 0;
  if (r + separation <= planetRadius) return 1;
  if (Math.abs(r - separation) >= planetRadius) return 0;
  const cosine = (r*r + separation*separation - planetRadius*planetRadius) / (2*r*separation);
  return Math.acos(clamp(cosine, -1, 1)) / Math.PI;
}

function integrateRadialBrightness(start: number, end: number, bandId: TransitBandId, fraction: (r: number) => number) {
  if (!(end > start)) return 0;
  // Simpson integration resolves the two ring/planet intersection boundaries
  // without introducing a separate raster grid or viewport-dependent result.
  const intervals = 512;
  const step = (end - start) / intervals;
  let sum = 0;
  for (let i = 0; i <= intervals; i++) {
    const r = start + step*i;
    const mu = Math.sqrt(Math.max(0, 1 - r*r));
    const value = 2*r*limbDarkenedIntensity(mu, bandId)*fraction(r);
    sum += value * (i === 0 || i === intervals ? 1 : i % 2 ? 4 : 2);
  }
  return sum * step / 3;
}

/** Integrate the limb-darkened stellar flux hidden by an opaque circular planet. */
export function occultedFlux(planetRadius: number, separation: number, bandId: TransitBandId = DEFAULT_TRANSIT_BAND) {
  if (![planetRadius, separation].every(Number.isFinite) || planetRadius <= 0 || separation < 0) return 0;
  if (separation >= 1 + planetRadius) return 0;
  if (planetRadius >= 1 + separation) return 1;

  const fullyCoveredTo = clamp(planetRadius - separation, 0, 1);
  const partialStart = Math.max(0, Math.abs(separation - planetRadius));
  const partialEnd = Math.min(1, separation + planetRadius);
  const fullyCovered = integrateRadialBrightness(0, fullyCoveredTo, bandId, () => 1);
  const partial = integrateRadialBrightness(partialStart, partialEnd, bandId,
    r => hiddenRingFraction(r, planetRadius, separation));
  return clamp((fullyCovered + partial) / meanStellarIntensity(bandId), 0, 1);
}

export type TransitContacts = Readonly<{ first: number; second: number | null; third: number | null; fourth: number }>;
type OrbitProjection = Readonly<{ x: number; y: number; k: number; separation: number; front: boolean; angle: number }>;
type TransitOrbitFrame = Readonly<{ k:number; a:number; e:number; omega:number; cosInclination:number; meanAtTransit:number }>;
const TAU = Math.PI*2;
const transitOrbitCache = new WeakMap<object,Map<string,TransitOrbitFrame>>();

function eccentricAnomalyAtTrueAnomaly(trueAnomaly:number,e:number) {
  return 2*Math.atan2(Math.sqrt(1-e)*Math.sin(trueAnomaly/2),Math.sqrt(1+e)*Math.cos(trueAnomaly/2));
}

function orbitPosition(a:number,e:number,omega:number,cosInclination:number,meanAnomaly:number) {
  let eccentricAnomaly=meanAnomaly+e*Math.sin(meanAnomaly);
  for(let i=0;i<6;i++) eccentricAnomaly-=(eccentricAnomaly-e*Math.sin(eccentricAnomaly)-meanAnomaly)/(1-e*Math.cos(eccentricAnomaly));
  const trueAnomaly=2*Math.atan2(Math.sqrt(1+e)*Math.sin(eccentricAnomaly/2),
    Math.sqrt(1-e)*Math.cos(eccentricAnomaly/2));
  const radius=a*(1-e*Math.cos(eccentricAnomaly));
  const argument=trueAnomaly+omega;
  const x=-radius*Math.cos(argument),y=radius*Math.sin(argument)*cosInclination;
  return {eccentricAnomaly,argument,x,y,separation:Math.hypot(x,y)};
}

function transitOrbitFrame(p:TransitPlanet,starKm:number,impact:number):TransitOrbitFrame {
  let planetCache=transitOrbitCache.get(p);
  if(!planetCache){planetCache=new Map();transitOrbitCache.set(p,planetCache);}
  const b=Math.abs(impact),key=starKm+':'+b;
  const cached=planetCache.get(key);
  if(cached)return cached;
  const k=p.radiusEarth*EARTH_RADIUS_KM/starKm;
  const a=p.semiMajorAu*AU_KM/starKm;
  const ec=p.eccentricityCosPeriastron??0,es=p.eccentricitySinPeriastron??0;
  const e=Math.hypot(ec,es),omega=Math.atan2(es,ec);
  const transitEccentricAnomaly=eccentricAnomalyAtTrueAnomaly(Math.PI/2-omega,e);
  const approximateMean=transitEccentricAnomaly-e*Math.sin(transitEccentricAnomaly);
  const minimumAtInclination=(cosInclination:number)=>{
    let left=approximateMean-.15,right=approximateMean+.15;
    const ratio=(Math.sqrt(5)-1)/2;
    let c=right-ratio*(right-left),d=left+ratio*(right-left);
    let qc=orbitPosition(a,e,omega,cosInclination,c).separation;
    let qd=orbitPosition(a,e,omega,cosInclination,d).separation;
    for(let i=0;i<58;i++){
      if(qc<qd){right=d;d=c;qd=qc;c=right-ratio*(right-left);qc=orbitPosition(a,e,omega,cosInclination,c).separation;}
      else{left=c;c=d;qc=qd;d=left+ratio*(right-left);qd=orbitPosition(a,e,omega,cosInclination,d).separation;}
    }
    return (left+right)/2;
  };
  let low=0,high=1;
  for(let i=0;i<34;i++){
    const middle=(low+high)/2;
    if(orbitPosition(a,e,omega,middle,minimumAtInclination(middle)).separation<b)low=middle;
    else high=middle;
  }
  const cosInclination=(low+high)/2;
  const frame=Object.freeze({k,a,e,omega,cosInclination,meanAtTransit:minimumAtInclination(cosInclination)});
  planetCache.set(key,frame);
  return frame;
}

function projectedOrbit(p:TransitPlanet,starKm:number,hours:number,impact:number):OrbitProjection {
  const {k,a,e,omega,cosInclination,meanAtTransit}=transitOrbitFrame(p,starKm,impact);
  const angle=TAU*hours/(24*p.periodDays);
  const state=orbitPosition(a,e,omega,cosInclination,meanAtTransit+angle);
  return {...state,k,front:Math.sin(state.argument)>0,angle};
}

function contactTime(p:TransitPlanet,starKm:number,impact:number,target:number,sign:-1|1):number|null {
  let inside=0, outside=p.periodDays*24*.25;
  if(projectedOrbit(p,starKm,sign*outside,impact).separation<target)return null;
  for(let i=0;i<48;i++) {
    const middle=(inside+outside)/2;
    if(projectedOrbit(p,starKm,sign*middle,impact).separation<target)inside=middle;
    else outside=middle;
  }
  return sign*(inside+outside)/2;
}

/** Geometric contact times from a fitted eccentric Kepler orbit, in hours. */
export function transitContactsHours(p: TransitPlanet, starKm: number, impactParameter: number): TransitContacts | null {
  const k=p.radiusEarth*EARTH_RADIUS_KM/starKm;
  const a=p.semiMajorAu*AU_KM/starKm;
  const e=Math.hypot(p.eccentricityCosPeriastron??0,p.eccentricitySinPeriastron??0);
  const b=Math.abs(impactParameter);
  if (![k,a,b,p.periodDays,e].every(Number.isFinite) || k<=0 || a<=0 || b>=1+k || e>=1 || p.periodDays<=0) return null;
  const first=contactTime(p,starKm,b,1+k,-1),fourth=contactTime(p,starKm,b,1+k,1);
  if(first===null||fourth===null)return null;
  const inner=b<1-k;
  const second=inner?contactTime(p,starKm,b,1-k,-1):null;
  const third=inner?contactTime(p,starKm,b,1-k,1):null;
  return Object.freeze({first,second,third,fourth});
}

export function transitDurationHours(p: TransitPlanet, starKm: number, impact = 0) {
  const contacts=transitContactsHours(p,starKm,impact);
  return contacts?contacts.fourth-contacts.first:0;
}

export function transitWindowHours(p: TransitPlanet, starKm: number) {
  return transitDurationHours(p,starKm)*2.6;
}

export function transitSample(p: TransitPlanet, starKm: number, hours: number, impact = .25, bandId: TransitBandId = DEFAULT_TRANSIT_BAND) {
  const {x,y,k,separation,front,angle}=projectedOrbit(p,starKm,hours,impact);
  const atNumericalContact=separation>=1+k-1e-9;
  const deficit = front && !atNumericalContact ? occultedFlux(k,separation,bandId) : 0;
  const stage = !front || atNumericalContact ? '凌星外'
    : separation > 1-k ? x<0 ? '进入恒星圆面' : '离开恒星圆面' : '完全进入';
  return { x, y, k, separation, flux: 1-deficit, deficit, front, stage, angle };
}

/** Exposure-averaged sample matching the 2.15 minute Spitzer cadence. */
export function transitExposureSample(
  p: TransitPlanet,
  starKm: number,
  hours: number,
  impact = .25,
  bandId: TransitBandId = DEFAULT_TRANSIT_BAND,
) {
  const center = transitSample(p,starKm,hours,impact,bandId);
  const halfExposure = SPITZER_EXPOSURE_MINUTES / 120;
  const intervals = 8;
  let sum = 0;
  for (let i = 0; i <= intervals; i++) {
    const offset = -halfExposure + 2*halfExposure*i/intervals;
    const flux = transitSample(p,starKm,hours+offset,impact,bandId).flux;
    sum += flux * (i === 0 || i === intervals ? 1 : i % 2 ? 4 : 2);
  }
  const flux = sum/(3*intervals);
  return { ...center, flux, deficit: 1-flux };
}
