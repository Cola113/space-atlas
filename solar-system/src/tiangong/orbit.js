import { Vector3, Matrix3, MathUtils } from 'three';
import { HelioState } from 'astronomy-engine';
import { bodyOrientation } from '../physics/orientation.js';
import { physicalTime } from '../physics/time.js';
import { physicalData } from '../physical-scale.js';
import { AU_KM } from '../physics/definitions.js';
import source from './pass.json';

// CCSDS OEM, geocentric EME2000 in km and km/s. Never use scene/display
// radii, orbit spacings or the main camera as physical inputs.
export const EARTH_RADIUS = physicalData.earth.radiusKm;
const origin=Date.parse(source.startUTC);
const dt=source.stepSeconds;
const knots=source.states;
const d=MathUtils.radToDeg;

// Four successive states and their derivatives constrain a degree-seven
// Hermite polynomial. Return the analytical derivative, not a frame delta.
// Shift the stencil only on a knot, where value and derivative agree.
export function orbitState(time) {
  const tick=(time-origin)/(1000*dt);
  return interpolateTrack(knots,dt,tick);
}

export function interpolateTrack(knots,dt,tick){
  if(!(dt>0)||knots.length<4||!Number.isFinite(tick)||tick<1||tick>knots.length-2)throw new RangeError('Outside the archived pass');
  const first=Math.min(knots.length-4,Math.floor(tick)-1);
  const x=tick-first;
  const p=[0,0,0],v=[0,0,0];
  for(let i=0;i<4;i++){
    let L=1,derivative=0,atKnot=0;
    for(let j=0;j<4;j++)if(i!==j){
      derivative=(derivative*(x-j)+L)/(i-j);
      L*=(x-j)/(i-j);
      atKnot+=1/(i-j);
    }
    const y=x-i;
    const row=knots[first+i];
    for(let k=0;k<3;k++){
      const slope=dt*row[k+3]-2*atKnot*row[k];
      const value=row[k]+y*slope;
      p[k]+=L*L*value;
      v[k]+=(L*L*slope+2*L*derivative*value)/dt;
    }
  }
  return {position:new Vector3(...p),velocity:new Vector3(...v)};
}

export function stationFrame(time){
  const {position,velocity}=orbitState(time);
  const scale=physicalTime(new Date(time));
  const {prime,east,north}=bodyOrientation('earth',scale);
  const earth=HelioState('Earth',scale.astronomy);
  const sunWorld=new Vector3(-earth.x,-earth.y,-earth.z).multiplyScalar(AU_KM).sub(position);
  const solarRadius=Math.asin(physicalData.sun.radiusKm/sunWorld.length());
  const length=position.length();
  // The presentation frame is local-vertical / local-horizontal:
  // +Y is zenith, -Z is along track, +X is starboard. Not a telemetry attitude.
  const up=position.clone().normalize();
  const right=velocity.clone().cross(up).normalize();
  const aft=right.clone().cross(up);
  const basis=new Matrix3().set(
    right.x,up.x,aft.x,
    right.y,up.y,aft.y,
    right.z,up.z,aft.z,
  );
  const earthFrame=new Matrix3().set(
    prime.x,prime.y,prime.z,
    east.x,east.y,east.z,
    north.x,north.y,north.z,
  ).multiply(basis);
  const sun=sunWorld.normalize().applyMatrix3(basis.clone().transpose());
  const depression=Math.acos(EARTH_RADIUS/length);
  const elevation=Math.asin(MathUtils.clamp(sun.y,-1,1))+depression;
  const visible=MathUtils.smoothstep(elevation,-solarRadius,solarRadius);
  return {time,position,velocity,basis,earthFrame,sun,solarRadius,visible,
    height:length-EARTH_RADIUS,altitude:d(elevation),
    latitude:d(Math.asin(up.dot(north))),longitude:d(Math.atan2(up.dot(east),up.dot(prime)))};
}

const at=stamp=>Date.parse('2026-12-14T'+stamp+'Z');
function crossing(from,to,value){
  let a=at(from),b=at(to),low=value(stationFrame(a));
  if(low*value(stationFrame(b))>0)throw Error('Invalid event bracket');
  while(b-a>1){
    const c=Math.floor((a+b)/2);
    if(value(stationFrame(c))*low>0)a=c;else b=c;
  }
  return b;
}
// One actual descending-node-to-descending-node interval, not a circular
// 90-minute loop. The scene stops at the end: Earth has rotated underneath.
const start=crossing('08:40:00','08:44:00',f=>f.latitude);
const end=crossing('10:12:00','10:16:00',f=>f.latitude);
const dawn=crossing('08:44:00','08:48:00',f=>f.altitude);
const dusk=crossing('09:40:00','09:44:00',f=>f.altitude);
// First and last photosphere contacts with the geometric horizon. The
// one-minute hand-controlled view is centred on the same crossing as the pass.
const firstLight=crossing('08:44:00','08:48:00',f=>f.altitude+d(f.solarRadius));
const fullLight=crossing('08:44:00','08:48:00',f=>f.altitude-d(f.solarRadius));
export const PASS=Object.freeze({start,end,dawn,dusk,firstLight,fullLight,
  dawnStart:dawn-30000,dawnEnd:dawn+30000,
  ocean:at('09:15:21'), city:at('09:40:12'),duration:end-start});

export function passTime(time){
  return new Date(time+8*3600e3).toISOString().slice(11,19);
}
export function locationName(f) {
  const lon=f.longitude,lat=f.latitude;
  if(lon>=116 && lon<123 && lat>=27 && lat<=34)return '长三角上空';
  if(lon>=109 && lon<116 && lat>20)return '中国南方';
  if(lon>=123 && lon<130 && lat>=27)return '东海与黄海之间';
  if(lon>96 && lon<109 && lat>15)return '中南半岛';
  if(lon>39 && lon<53 && lat< -25 && lat> -34)return '马达加斯加岛以南';
  if(lon>14 && lon<=39 && lat< -25)return '非洲南端外海';
  if(lon> -82 && lon< -49 && lat> -30 && lat<0)return '南美洲';
  if(lon>39 && lon<=105 && lat<16)return '印度洋';
  if(lon>=-55 && lon<=14 && lat<0)return '南大西洋';
  if(lon>=130 && lon<149 && lat>20)return '日本附近';
  if(lon>=149 || lon<= -82)return '太平洋';
  return '近地轨道';
}
