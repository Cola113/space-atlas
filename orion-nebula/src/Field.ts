// Projection onto the observation plane is constrained by the Hubble composite. Depth is authored.
export const EXTENT = [32, 24, 26] as const;
export const FIELD_SIZE = [160, 128, 144] as const;
export const REFERENCE_WIDTH = 32;
export const REFERENCE_EYE_DISTANCE = 44;
export interface ImageGuide { width:number;height:number;data:Uint8ClampedArray }
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
function hash(x:number,y:number,z:number){let h=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(z,2147483647);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295;}
function noise(x:number,y:number,z:number){
 const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
 const fx=x-ix,fy=y-iy,fz=z-iz,a=fx*fx*(3-2*fx),b=fy*fy*(3-2*fy),c=fz*fz*(3-2*fz);
 const mix=(x:number,y:number,t:number)=>x+(y-x)*t;
 return mix(mix(mix(hash(ix,iy,iz),hash(ix+1,iy,iz),a),mix(hash(ix,iy+1,iz),hash(ix+1,iy+1,iz),a),b),mix(mix(hash(ix,iy,iz+1),hash(ix+1,iy,iz+1),a),mix(hash(ix,iy+1,iz+1),hash(ix+1,iy+1,iz+1),a),b),c);
}
export function guideLuminance(guide:ImageGuide|undefined,u:number,v:number){
 if(!guide)return .4;
 const x=clamp(u)*(guide.width-1),y=clamp(1-v)*(guide.height-1),ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
 const l=(x:number,y:number)=>{const i=(Math.min(y,guide.height-1)*guide.width+Math.min(x,guide.width-1))*4;return (guide.data[i]*.2126+guide.data[i+1]*.7152+guide.data[i+2]*.0722)/255;};
 return (l(ix,iy)*(1-fx)+l(ix+1,iy)*fx)*(1-fy)+(l(ix,iy+1)*(1-fx)+l(ix+1,iy+1)*fx)*fy;
}
const referenceScale=(z:number)=>REFERENCE_WIDTH*(1-z/REFERENCE_EYE_DISTANCE);
export function referenceUv(x:number,y:number,z:number):[number,number]{
 const scale=referenceScale(z);
 return [x/scale+.5,y/scale+.5];
}
export function referencePosition(u:number,v:number,z:number):[number,number,number]{
 const scale=referenceScale(z);
 return [(u-.5)*scale,(v-.5)*scale,z];
}
// Shared image-plane landmarks, UV with north = +v. Positions locate regions
// on the outreach composite, while the z layers illustrate the blister model.
export const TRAPEZIUM = [.445, .55, -6.5] as const;
export const DARK_BAY = [.333, .625, 6.2] as const;
export const M43 = [.323, .795, -1.6] as const;
export const ORION_BAR = [.417, .486, -3.3] as const;
const gaussian=(x:number,y:number)=>Math.exp(-(x*x+y*y));
const layer=(z:number,depth:number,width:number)=>Math.exp(-(((z-depth)/width)**2));
export function wallDepth(u:number,v:number){
 const cavity=gaussian((u-TRAPEZIUM[0])/.225,(v-TRAPEZIUM[1])/.23);
 const m43=gaussian((u-M43[0])/.067,(v-M43[1])/.075);
 const slope=(v-ORION_BAR[1])+.7*(u-ORION_BAR[0]);
 const bar=gaussian((u-ORION_BAR[0])/.085,slope/.025);
 return 1.5-12*cavity-4.5*m43+3.7*bar-1.5*Math.sin(u*8+v*5);
}
export function sampleField(x:number,y:number,z:number,guide?:ImageGuide):[number,number,number,number]{
 const edge=(1-smooth(29,32,Math.abs(x)))*(1-smooth(21,24,Math.abs(y)))*(1-smooth(23,26,Math.abs(z)));
 if(edge===0)return [0,0,0,0];
 const [u,v]=referenceUv(x,y,z);
 const imageEdge=smooth(0,.15,Math.min(u,v,1-u,1-v));
 if(imageEdge===0)return [0,0,0,0];
 const radial=1-smooth(.38,.71,Math.hypot((u-.5)*.93,v-.5));
 const lum=guideLuminance(guide,u,v);
 const fine=noise(x*.32+19,y*.32+8,z*.32+4)*.65+noise(x*.9+4,y*.9,z*.9)*.35;
 const depth=wallDepth(u,v);
 const bar=gaussian((u-ORION_BAR[0])/.10,((v-ORION_BAR[1])+.7*(u-ORION_BAR[0]))/.034);
 const m43=gaussian((u-M43[0])/.062,(v-M43[1])/.078);
 const cavity=gaussian((u-TRAPEZIUM[0])/.24,(v-TRAPEZIUM[1])/.24);
 const wall=layer(z,depth,2.4+2*(1-cavity));
 const body=layer(z,depth-4.4,5)*.25;
 const front=layer(z,2.3,5.5)*(.07+.10*(1-cavity));
 const wallDensity=(wall+body+front)*(.03+lum*.62);
 const ionization=bar*layer(z,ORION_BAR[2],1.9)*(.045+lum*.24)+
  m43*layer(z,M43[2],2.65)*(.035+lum*.23);
 const bay=gaussian(((u-DARK_BAY[0])+.28*(v-DARK_BAY[1]))/.067,(v-DARK_BAY[1])/.083);
 const divide=gaussian((u-.355)/.099,((v-.704)+.15*(u-.355))/.024);
 const darkFactor=1-smooth(.14,.43,lum);
 const dust=(.032*wall*darkFactor + (.26*bay+.16*divide)*layer(z,DARK_BAY[2],1.55)*(.27+.73*darkFactor));
 const visibility=edge*imageEdge*radial;
 return [(wallDensity+ionization)*visibility*(.79+.42*fine),dust*visibility,bar,m43];
}
export function buildField(guide?:ImageGuide){
 const [nx,ny,nz]=FIELD_SIZE,data=new Uint8Array(nx*ny*nz*4);let i=0;
 for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
  const s=sampleField((x/(nx-1)*2-1)*EXTENT[0],(y/(ny-1)*2-1)*EXTENT[1],(z/(nz-1)*2-1)*EXTENT[2],guide);
  data[i++]=Math.round(clamp(s[0])*255);data[i++]=Math.round(clamp(s[1])*255);data[i++]=Math.round(s[2]*255);data[i++]=Math.round(s[3]*255);
 }
 return data;
}
