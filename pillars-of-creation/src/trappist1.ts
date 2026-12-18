import { TrappistArt } from './trappist-art';

// TRAPPIST-1 seven-planet resonant system grounded in Agol et al. (2021) PSJ 2, 1
// (Refining the Transit-timing and Photometric Analysis of TRAPPIST-1: Masses, Radii, Densities, Dynamics, and Ephemerides).

const AU_KM = 149_597_870.7;
const EARTH_RADIUS_KM = 6_371.0;
const SOLAR_RADIUS_KM = 695_700.0;
const MOON_RADIUS_KM = 1_737.4;

export interface TrappistPlanet {
  id: 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
  name: string;
  periodDays: number;
  semiMajorAu: number;
  radiusEarth: number;
  massEarth: number;
  densityGcm3: number;
  insolationEarth: number;
  eqTempK: number;
  habitableZone: 'inner' | 'optimistic' | 'conservative' | 'outer';
  color: string;
  accent: string;
  phaseRad: number;
  summary: string;
}

export const TRAPPIST1_STAR = Object.freeze({
  name: 'TRAPPIST-1',
  spectralType: 'M8V 超冷红矮星',
  distanceLy: 40.66,
  massSolar: 0.0898,
  radiusSolar: 0.1192,
  radiusKm: 0.1192 * SOLAR_RADIUS_KM,
  teffK: 2566,
  luminositySolar: 0.000553,
  hzInnerAu: 0.024, // Optimistic HZ inner edge (Kopparapu et al.)
  hzConservativeInnerAu: 0.028,
  hzConservativeOuterAu: 0.049,
  hzOuterAu: 0.056,
  citation: 'Agol 等 (2021) PSJ 2, 1 · NASA 系外行星档案（距离 40.66 光年）',
});

export const TRAPPIST1_PLANETS: readonly TrappistPlanet[] = Object.freeze([
  {
    id: 'b',
    name: 'TRAPPIST-1b',
    periodDays: 1.51087,
    semiMajorAu: 0.01154,
    radiusEarth: 1.116,
    massEarth: 1.374,
    densityGcm3: 5.45,
    insolationEarth: 4.15,
    eqTempK: 400,
    habitableZone: 'inner',
    color: '#c97b58',
    accent: '#f0b08a',
    phaseRad: 0.35,
    summary: '最内侧行星，JWST MIRI 2023 热发射观测显示其昼面温度接近约 500 K，几乎无厚重大气层，更似灼热裸露玄武岩世界。',
  },
  {
    id: 'c',
    name: 'TRAPPIST-1c',
    periodDays: 2.42193,
    semiMajorAu: 0.01580,
    radiusEarth: 1.097,
    massEarth: 1.308,
    densityGcm3: 5.45,
    insolationEarth: 2.21,
    eqTempK: 342,
    habitableZone: 'inner',
    color: '#d49a6a',
    accent: '#f3cfa4',
    phaseRad: 1.62,
    summary: '与 b 呈近似 8:5 轨道共振，JWST 15 μm 测光排除金星式稠密 CO₂ 大气，可能仅存稀薄氧气/二氧化碳大气或裸岩地表。',
  },
  {
    id: 'd',
    name: 'TRAPPIST-1d',
    periodDays: 4.04922,
    semiMajorAu: 0.02227,
    radiusEarth: 0.788,
    massEarth: 0.388,
    densityGcm3: 4.35,
    insolationEarth: 1.11,
    eqTempK: 288,
    habitableZone: 'optimistic',
    color: '#b78a7c',
    accent: '#e2beb2',
    phaseRad: 2.95,
    summary: '七颗行星中较小的一颗，接收到的恒星辐照与地球接近。仅凭辐照量还不能确定地表温度。',
  },
  {
    id: 'e',
    name: 'TRAPPIST-1e',
    periodDays: 6.10101,
    semiMajorAu: 0.02925,
    radiusEarth: 0.920,
    massEarth: 0.692,
    densityGcm3: 4.90,
    insolationEarth: 0.646,
    eqTempK: 251,
    habitableZone: 'conservative',
    color: '#5fa3c7',
    accent: '#9bd8f5',
    phaseRad: 4.25,
    summary: '半径约为地球的 92%，接收的辐照约为地球的 65%。能否留住大气、地表能否存在液态水仍待确认。',
  },
  {
    id: 'f',
    name: 'TRAPPIST-1f',
    periodDays: 9.20754,
    semiMajorAu: 0.03849,
    radiusEarth: 1.045,
    massEarth: 1.039,
    densityGcm3: 5.02,
    insolationEarth: 0.373,
    eqTempK: 219,
    habitableZone: 'conservative',
    color: '#7da5b8',
    accent: '#bbd9e8',
    phaseRad: 5.15,
    summary: '尺寸几乎与地球相同（1.05 R⊕、1.04 M⊕），处于宜居带中部，在富含 CO₂ 或水冰外壳模型中具冰下海洋潜力。',
  },
  {
    id: 'g',
    name: 'TRAPPIST-1g',
    periodDays: 12.35245,
    semiMajorAu: 0.04683,
    radiusEarth: 1.129,
    massEarth: 1.321,
    densityGcm3: 5.06,
    insolationEarth: 0.252,
    eqTempK: 199,
    habitableZone: 'conservative',
    color: '#8e9eb8',
    accent: '#c5d4ec',
    phaseRad: 0.95,
    summary: '系统中半径最大的行星。它绕主星转三圈的时间，大致相当于内侧的 f 转四圈。',
  },
  {
    id: 'h',
    name: 'TRAPPIST-1h',
    periodDays: 18.76795,
    semiMajorAu: 0.06189,
    radiusEarth: 0.755,
    massEarth: 0.326,
    densityGcm3: 4.16,
    insolationEarth: 0.144,
    eqTempK: 173,
    habitableZone: 'outer',
    color: '#9ea8be',
    accent: '#d5deef',
    phaseRad: 2.25,
    summary: '最外侧行星公转一周约 18.77 天，轨道半径也只有水星的约六分之一。冰层是对其外观的一种设想。',
  },
]);

export type TrappistViewMode = 'orbit' | 'size' | 'portrait' | 'sky';

/** Exact angular diameter (degrees) of a sphere of radiusKm viewed from distanceAu. */
export function trappistAngularDiameterDeg(radiusKm: number, distanceAu: number): number {
  const distKm = Math.max(1e-6, distanceAu) * AU_KM;
  return 2 * Math.asin(Math.min(1, radiusKm / distKm)) * (180 / Math.PI);
}

/** Exact host-star apparent angular diameter (degrees) seen from planet `planetId`. */
export function trappistStarAngularDegFrom(planetId: TrappistPlanet['id']): number {
  const p = TRAPPIST1_PLANETS.find((x) => x.id === planetId) ?? TRAPPIST1_PLANETS[3];
  return trappistAngularDiameterDeg(TRAPPIST1_STAR.radiusKm, p.semiMajorAu);
}

/** Maximum apparent angular diameter (degrees) of target planet seen from observer planet at closest conjunction. */
export function trappistMaxNeighborAngularDeg(observerId: TrappistPlanet['id'], targetId: TrappistPlanet['id']): number {
  const obs = TRAPPIST1_PLANETS.find((x) => x.id === observerId);
  const tgt = TRAPPIST1_PLANETS.find((x) => x.id === targetId);
  if (!obs || !tgt || obs.id === tgt.id) return 0;
  const minDistAu = Math.abs(obs.semiMajorAu - tgt.semiMajorAu);
  return trappistAngularDiameterDeg(tgt.radiusEarth * EARTH_RADIUS_KM, minDistAu);
}

const TAU = 2*Math.PI;
const clamp = (v:number,lo:number,hi:number) => Math.max(lo, Math.min(hi,v));
const phase = (p:TrappistPlanet, days:number) => p.phaseRad + TAU*(days%p.periodDays)/p.periodDays;

// Circular, coplanar illustration. The observer is four degrees inside the
// dayside from the north pole of synchronous e. Use the same orbital phases
// as the orbit view, subtract the observer's radius and project onto the
// tangent plane at the host. There is no per-planet screen-space offset.
export function twilightGeometry(days:number) {
  const e = TRAPPIST1_PLANETS[3];
  const latitude = 86*Math.PI/180;
  const r = e.radiusEarth * EARTH_RADIUS_KM/AU_KM;
  const toStar = e.semiMajorAu - r*Math.cos(latitude);
  const z = -r*Math.sin(latitude);
  const distance = Math.hypot(toStar,z);
  const starRadius = Math.tan(Math.asin(TRAPPIST1_STAR.radiusKm/AU_KM/distance));
  const altitude = Math.PI/2-latitude+Math.atan2(z,toStar);
  const neighbors = TRAPPIST1_PLANETS.filter(p=>p!==e).map(p=>{
    const angle = phase(p,days)-phase(e,days);
    const f = toStar-p.semiMajorAu*Math.cos(angle);
    const side = -p.semiMajorAu*Math.sin(angle);
    const depth = (f*toStar + z*z)/distance;
    const up = (toStar*z-z*f)/distance;
    const dist = Math.hypot(f,side,z);
    const radius = p.radiusEarth*EARTH_RADIUS_KM/AU_KM;
    return { p, x:side/depth, y:up/depth, depth, radius:radius/depth,
      degrees:trappistAngularDiameterDeg(p.radiusEarth*EARTH_RADIUS_KM,dist) };
  }).filter(n=>n.depth>0).sort((a,b)=>b.depth-a.depth);
  return { distance, starRadius, altitude, neighbors };
}

export class TrappistRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 1;
  private height = 1;
  private simDays = 0;
  private playing = true;
  private mode: TrappistViewMode = 'orbit';
  private selectedId: TrappistPlanet['id'] = 'e';
  private hitTargets: Array<{ id: TrappistPlanet['id']; x: number; y: number; r: number }> = [];
  private art?: TrappistArt;
  private backdrop?: HTMLCanvasElement;
  private coastline?: HTMLCanvasElement;
  private cardBody = '';
  private azimuth = 0;
  private tilt = .57;
  private zoom = 1;
  private longitude = 0;
  private latitude = 0;
  speed = .18;

  constructor(private readonly canvas:HTMLCanvasElement, private wake:()=>void) {
    this.ctx = canvas.getContext('2d', {alpha:false})!;
  }
  get viewMode() { return this.mode; }
  get selectedPlanet() { return TRAPPIST1_PLANETS.find(p=>p.id===this.selectedId)!; }
  get isPlaying() { return this.playing; }
  get dynamic() { return this.playing && (this.mode==='orbit' || this.mode==='sky'); }
  setElapsedDays(days:number){ this.simDays = days; }
  get elapsedDays() { return this.simDays; }
  setViewMode(next:TrappistViewMode){ this.mode=next; }
  setSelected(id:TrappistPlanet['id']) { this.selectedId=id; }
  setPlaying(next:boolean) { this.playing=next; }
  dispose(){this.art?.dispose();}

  pose(){return [this.azimuth,this.tilt,this.zoom,this.longitude,this.latitude];}
  restore(values:number[]){
    if(values.length!==5 || !values.every(Number.isFinite)) return;
    this.azimuth=values[0]%TAU;
    this.tilt=clamp(values[1],.15,1);
    this.zoom=clamp(values[2],.65,3.5);
    this.longitude=values[3]%TAU;
    this.latitude=clamp(values[4],-1.5,1.5);
  }
  drag(dx:number,dy:number){
    if(this.mode==='orbit'){
      this.azimuth=(this.azimuth+dx*.009)%TAU;
      this.tilt=clamp(this.tilt+dy*.004,.15,1);
    }else if(this.mode==='portrait'){
      this.longitude=(this.longitude+dx*.009)%TAU;
      this.latitude=clamp(this.latitude+dy*.007,-1.5,1.5);
    }
  }
  zoomBy(k:number){this.zoom=clamp(this.zoom*k,.65,3.5);}
  reset(){this.restore([0,.57,1,0,0]);}

  resize(width:number,height:number){
    const dpr=Math.min(devicePixelRatio||1,2);
    width=Math.max(1,width); height=Math.max(1,height);
    if(this.width===width && this.height===height && this.canvas.width===Math.round(width*dpr))return;
    this.width=width;this.height=height;
    this.canvas.width=Math.round(width*dpr);this.canvas.height=Math.round(height*dpr);
    this.ctx.setTransform(this.canvas.width/width,0,0,this.canvas.height/height,0,0);
    this.backdrop=this.coastline=undefined;
  }
  step(dtSec:number){
    if(this.dynamic)this.simDays+=clamp(dtSec,0,.1)*this.speed;
  }
  hitTest(x:number,y:number) {
    return this.hitTargets.map(h=>({...h,d:Math.hypot(x-h.x,y-h.y)}))
      .filter(h=>h.d<=Math.max(20,h.r+6)).sort((a,b)=>a.d-b.d)[0]?.id ?? null;
  }

  render(){
    this.art ??= new TrappistArt(this.wake);
    this.hitTargets=[];
    if(this.mode==='sky') this.drawSky();
    else {
      if(!this.backdrop) this.backdrop=this.makeSpace();
      this.ctx.drawImage(this.backdrop,0,0,this.width,this.height);
      if(this.mode==='orbit') this.drawOrbits();
      if(this.mode==='size') this.drawSizeComparison();
      if(this.mode==='portrait') this.drawPortrait();
    }
    const hero=document.querySelector<HTMLCanvasElement>('#tp-hero');
    if(hero && this.cardBody!==this.selectedId){
      const g=hero.getContext('2d')!;
      g.clearRect(0,0,hero.width,hero.height);
      const p=this.selectedPlanet;
      const fill=g.createRadialGradient(334,176,100,334,176,275);
      fill.addColorStop(0,p.accent+'48');fill.addColorStop(1,p.color+'00');
      g.fillStyle=fill;g.fillRect(0,0,hero.width,hero.height);
      this.disk(TRAPPIST1_PLANETS.indexOf(p),334,173,145,g);
      this.cardBody=p.id;
    }
  }

  private makeSpace(){
    const c=document.createElement('canvas');
    c.width=this.canvas.width;c.height=this.canvas.height;
    const g=c.getContext('2d')!;
    const w=c.width,h=c.height;
    let seed=83162;
    const roll=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const dustLayer=document.createElement('canvas');
    dustLayer.width=Math.max(1,Math.round(w/5));dustLayer.height=Math.max(1,Math.round(h/5));
    const clouds=dustLayer.getContext('2d')!;
    clouds.scale(dustLayer.width/w,dustLayer.height/h);
    clouds.fillStyle='#04060b';clouds.fillRect(0,0,w,h);
    for(let i=0;i<160;i++){
      const x=roll()*w,y=h*(.22+.54*x/w+.5*(roll()-.5)),r=roll()*h*.42;
      const dust=clouds.createRadialGradient(x,y,0,x,y,r);
      dust.addColorStop(0,i%3?'#41588909':'#a9595308');dust.addColorStop(1,'#111e3500');
      clouds.fillStyle=dust;clouds.fillRect(x-r,y-r,2*r,2*r);
    }
    g.filter='blur(6px)';
    g.drawImage(dustLayer,-16,-16,w+32,h+32);
    g.filter='none';
    for(let i=0;i<w*h/410;i++){
      const x=roll()*w,y=roll()*h,r=.4+1.35*Math.pow(roll(),9);
      g.fillStyle=roll()>.3?'#c4d8ff':'#ffdcab';
      g.globalAlpha=.11+.67*roll();
      g.fillRect(x,y,r,r);
      if(i%80===0){g.globalAlpha=.14;g.fillRect(x-3,y,7,1);g.fillRect(x,y-3,1,7);}
    }
    return c;
  }

  private disk(id:number,x:number,y:number,r:number,g=this.ctx,angle=0){
    g.save();
    g.translate(x,y);g.rotate(angle);
    const disk=this.art!.disk(id);
    if(disk){
      g.imageSmoothingQuality='high';
      g.drawImage(disk,-r,-r,2*r,2*r);
    }
    else{
      const lit=g.createRadialGradient(-r*.45,-r*.26,0,0,0,r);
      lit.addColorStop(0,id===9?'#fff5cd':TRAPPIST1_PLANETS[id]?.accent??'#d5e5ee');
      lit.addColorStop(.57,id===9?'#ff8e3f':TRAPPIST1_PLANETS[id]?.color??'#657aa5');
      lit.addColorStop(1,id===9?'#ae291a':'#131521');
      g.fillStyle=lit;g.beginPath();g.arc(0,0,r,0,TAU);g.fill();
    }
    g.restore();
  }
  private text(str:string,x:number,y:number,color='#c5d2e4',size=11,align:CanvasTextAlign='center'){
    const g=this.ctx;
    g.save();g.textAlign=align;g.textBaseline='middle';
    g.fillStyle=color;g.font='500 '+size+'px Consolas, "Microsoft YaHei", monospace';
    g.shadowBlur=5;g.shadowColor='black';g.fillText(str,x,y);
    g.restore();
  }
  private glow(x:number,y:number,r:number,c:string){
    const g=this.ctx;
    const halo=g.createRadialGradient(x,y,0,x,y,r);
    halo.addColorStop(0,c+'ee');halo.addColorStop(.18,c+'67');halo.addColorStop(.46,c+'1d');halo.addColorStop(1,c+'00');
    g.fillStyle=halo;g.fillRect(x-r,y-r,r*2,r*2);
  }
  private ring(x:number,y:number,r:number,c:string){
    const g=this.ctx;
    g.save();g.strokeStyle=c;g.lineWidth=1.4;
    for(let i=0;i<4;i++){
      g.beginPath();g.arc(x,y,r,i*TAU/4+.17,(i+1)*TAU/4-.17);g.stroke();
    }
    g.restore();
  }

  private drawOrbits(){
    const {ctx:g,width:w,height:h}=this;
    const cx=w*.5,cy=h*.514;
    const small=w<550||h<400;
    const radius=Math.min(w*.44,Math.max(1,h-(h>160?62:8))*.465/this.tilt)*this.zoom;
    const scale=radius/TRAPPIST1_PLANETS[6].semiMajorAu;
    const ellipse=(a:number)=>g.ellipse(cx,cy,a*scale,a*scale*this.tilt,0,0,TAU);
    const {hzInnerAu,hzOuterAu,hzConservativeInnerAu,hzConservativeOuterAu}=TRAPPIST1_STAR;
    for(const [a,b] of [[hzInnerAu,hzOuterAu],[hzConservativeInnerAu,hzConservativeOuterAu]]){
      g.fillStyle='#45cfac12';g.beginPath();ellipse(b);ellipse(a);g.fill('evenodd');
    }
    const starR=clamp(radius*.052,small?9:15,29);
    this.glow(cx,cy,starR*9,'#cc4421');
    const bodies=TRAPPIST1_PLANETS.map((p,i)=>{
      const t=phase(p,this.simDays)+this.azimuth;
      const r=p.semiMajorAu*scale;
      const selected=this.selectedId===p.id;
      g.strokeStyle=selected?'#ffe3bcd6':'#a1bce352';g.lineWidth=selected?1.45:.9;
      g.beginPath();ellipse(p.semiMajorAu);g.stroke();
      const x=cx+Math.cos(t)*r,y=cy+Math.sin(t)*r*this.tilt;
      return {x,y,pr:p.radiusEarth*clamp(radius*.036,5,16),p,i,selected};
    });
    this.glow(cx,cy,starR*2.1,'#ffd098');
    this.disk(9,cx,cy,starR);
    const labels:{x:number;y:number}[]=[];
    bodies.sort((a,b)=>Number(a.selected)-Number(b.selected)||a.y-b.y);
    for(const {x,y,pr,p,i,selected} of bodies){
      if(x<0||x>w||y<0||y>h)continue;
      this.hitTargets.push({id:p.id,x,y,r:pr});
      if(selected){this.glow(x,y,pr*3.2,p.color);this.ring(x,y,pr+5,'#ffdeb1');}
      this.disk(i,x,y,pr,g,Math.atan2(cy-y,cx-x)+Math.PI-.414);
    }
    for(const {x,y,pr,p,selected} of bodies.reverse()){
      if(x<0||x>w||y<0||y>h)continue;
      const gap=pr+(selected?15:11);
      const spot=[[0,-1],[1,0],[-1,0],[0,1],[1,-1],[-1,1]].map(([a,b])=>({x:x+a*gap,y:y+b*gap}))
        .find(pt=>pt.y>8&&pt.y<h-10&&pt.x>9&&pt.x<w-9&&Math.hypot(pt.x-cx,pt.y-cy)>starR+7&&
          !labels.some(l=>Math.hypot(l.x-pt.x,l.y-pt.y)<18)&&!bodies.some(l=>Math.hypot(l.x-pt.x,l.y-pt.y)<l.pr+6));
      if(spot){labels.push(spot);this.text(p.id,spot.x,spot.y,selected?'#ffdea3':'#e8eff9',small?12:15);}
    }
    if(h>160){
      this.text('TRAPPIST-1   /   40.66 LY',16,18,'#ffc28f',small?11:13,'left');
      this.text('T + '+this.simDays.toFixed(2)+' d',w-16,18,'#c7d3e4',11,'right');
      this.text(small?'青色环带 · 宜居带估计   /   星体放大':'青色环带 · 宜居带估计      轨道半径等比 · 星体放大      拖动改变视角',w/2,h-15,'#b8d4d9',11);
    }
  }

  private drawSizeComparison(){
    const {ctx:g,width:w,height:h}=this;
    const cols=(w>730 && w/h>1.75) || h<190 ? 9:3;
    const rows=9/cols;
    const room=h>235?74:35;
    const step=w*.94/cols;
    const line=(h-room)/rows;
    const unit=Math.max(1, Math.min(step*.34,(line-(h>300?41:22))*.37));
    if(cols===9){
      const sr=unit*TRAPPIST1_STAR.radiusKm/EARTH_RADIUS_KM;
      this.glow(-sr+w*.033,h/2,sr*1.34,'#e9572b');
      this.disk(9,-sr+w*.03,h/2,sr);
    }
    for(let i=0;i<9;i++){
      const p=TRAPPIST1_PLANETS[i];
      const radius=p?.radiusEarth??(i===7?1:MOON_RADIUS_KM/EARTH_RADIUS_KM);
      const x=w*.03+step*(i%cols+.5);
      const y=room/2+line*(Math.floor(i/cols)+.5)-(h>300?14:5);
      if(p) this.hitTargets.push({id:p.id,x,y,r:unit*radius});
      const selected=p?.id===this.selectedId;
      if(selected){this.glow(x,y,unit*2,p.color);this.ring(x,y,unit*radius+5,'#ffe2b2');}
      this.disk(i,x,y,unit*radius);
      const label=p?'1'+p.id:i===7?'地球':'月球';
      this.text(label,x,y+unit*1.14+(h>300?15:9),selected?'#ffdb9f':'#fff',h>300?13:10);
      if(line>101)this.text(radius.toFixed(2)+' R⊕',x,y+unit*1.14+33,'#a8b7c8',11);
    }
    this.text('等比例直径   /   地球 = 1.00 R⊕',w/2,h>235?18:8,'#ffdcaf',h>300?13:10);
    if(h>235)this.text(cols===9?'左侧弧缘为主星 · 半径约 13 R⊕    /    颜色与地貌为艺术示意':'颜色与地貌为艺术示意',w/2,h-13);
  }

  private drawPortrait(){
    const {ctx:g,width:w,height:h}=this;
    const p=this.selectedPlanet;
    const r=Math.min(w*.385,h*.371);
    const x=w*.5,y=h*.5;
    this.glow(x-r*.53,y-r*.36,r*1.47,p.color);
    this.glow(x,y,r*1.47,p.accent);
    const size=Math.max(16,Math.min(1320,Math.round(r*2*this.canvas.width/w)));
    const image=this.art!.portrait(TRAPPIST1_PLANETS.indexOf(p),size,this.longitude,this.latitude);
    if(image)g.drawImage(image,x-r,y-r,r*2,r*2);
    else this.disk(TRAPPIST1_PLANETS.indexOf(p),x,y,r);
    this.text(p.name+'   /   '+p.radiusEarth.toFixed(2)+' R⊕',w/2,Math.min(23,h*.066),'#f8d8ae',h>340?15:11);
    this.text('地貌与光照为艺术设想'+(image?' · 拖动查看另一面':''),w/2,h-Math.min(19,h*.057),'#ccd3e1',11);
  }

  private drawSky(){
    const {ctx:g,width:w,height:h}=this;
    const sky=twilightGeometry(this.simDays);
    const f=Math.min(w,h*1.42)/(2*Math.tan(11*Math.PI/180));
    const x=w*.5,y=h*.67-f*Math.tan(sky.altitude);
    const r=f*sky.starRadius;
    if(!this.coastline){
      const c=document.createElement('canvas');
      c.width=this.canvas.width;c.height=this.canvas.height;
      const bg=c.getContext('2d')!;
      const shore=this.art!.coast(c.width,c.height,[x/w,y/h,r*c.width/w]);
      if(shore)bg.drawImage(shore,0,0);
      else{
        const sunset=bg.createLinearGradient(0,0,0,c.height);
        sunset.addColorStop(0,'#191226');sunset.addColorStop(.67,'#fa944e');
        sunset.addColorStop(.671,'#4a2330');sunset.addColorStop(1,'#08091a');
        bg.fillStyle=sunset;bg.fillRect(0,0,c.width,c.height);
      }
      this.coastline=c;
    }
    g.drawImage(this.coastline,0,0,w,h);
    const labels:{x:number;y:number}[]=[];
    const bodies=[...sky.neighbors,{p:null,x:0,y:0,radius:sky.starRadius,depth:sky.distance,degrees:0}];
    for(const obj of bodies.sort((a,b)=>b.depth-a.depth)){
      if(!obj.p){
        this.glow(x,y,r*3.4,'#ffbb59');
        this.disk(9,x,y,r);
        const hot=g.createRadialGradient(x,y,0,x,y,r);
        hot.addColorStop(0,'#fff7c8ef');hot.addColorStop(.91,'#ffdb89d9');hot.addColorStop(1,'#ffac55ab');
        g.fillStyle=hot;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();continue;
      }
      const px=x+obj.x*f, py=y-obj.y*f, pr=obj.radius*f;
      if(px<0||px>w||Math.hypot(px-x,py-y)+pr<r&&obj.depth>sky.distance)continue;
      const near=obj.depth<sky.distance;
      g.fillStyle=near?'#2c1315':obj.p.accent;
      g.beginPath();g.arc(px,py,pr,0,TAU);g.fill();
      this.hitTargets.push({id:obj.p.id,x:px,y:py,r:pr});
      if(h<176)continue;
      const tx=clamp(px,42,w-42);
      let ty=py-r-18;
      while(labels.some(l=>Math.abs(l.x-tx)<84&&Math.abs(l.y-ty)<16))ty-=17;
      if(ty<48)continue;
      labels.push({x:tx,y:ty});
      g.strokeStyle='#fff1d998';g.beginPath();g.moveTo(px,py-pr-3);g.lineTo(tx,ty+8);g.stroke();
      this.text('1'+obj.p.id+'  '+obj.degrees.toFixed(2)+'°',tx,ty,'#fff1d6',11);
    }
    if(h>155){
      const moonR=f*Math.tan(.518*Math.PI/360);
      g.strokeStyle='#ffedd8bb';g.setLineDash([3,3]);g.beginPath();g.arc(w-94-moonR,21,moonR,0,TAU);g.stroke();g.setLineDash([]);
      this.text('地球满月 0.52°',w-9,21,'#f2dbcd',11,'right');
      this.text('1e  /  晨昏带',15,21,'#ffebce',12,'left');
    }
    this.text('海岸为艺术设想 · 主星视径 '+(Math.atan(sky.starRadius)*360/Math.PI).toFixed(2)+'°',w/2,h-13,'#ffdfbe',11);
  }
}
