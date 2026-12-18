import {
  DEFAULT_TRANSIT_BAND,
  TRANSIT_BANDS,
  SPITZER_EXPOSURE_MINUTES,
  limbDarkenedIntensity,
  transitDurationHours,
  transitContactsHours,
  transitExposureSample,
  transitWindowHours,
  type TransitBandId,
  type TransitPlanet,
} from './transit-model';

type Planet = TransitPlanet & { name: string; accent: string; id: string; impactParameter: number };
type Controls = {
  planets: readonly Planet[];
  starKm: number;
  starTempK: number;
  select: (id: 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h') => void;
  toggle: () => void;
  speed: () => void;
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const TAU = 2 * Math.PI;
const smooth = (x: number) => x*x*(3-2*x);
function hash2(x: number, y: number) {
  let n = Math.imul(x|0,374761393) + Math.imul(y|0,668265263) | 0;
  n = Math.imul(n ^ n>>>13,1274126177);
  return ((n ^ n>>>16)>>>0)/4294967295;
}
function valueNoise(x: number, y: number) {
  const ix=Math.floor(x),iy=Math.floor(y),fx=smooth(x-ix),fy=smooth(y-iy);
  const a=hash2(ix,iy),b=hash2(ix+1,iy),c=hash2(ix,iy+1),d=hash2(ix+1,iy+1);
  return (a+(b-a)*fx)+((c+(d-c)*fx)-(a+(b-a)*fx))*fy;
}

export class TransitExperiment {
  progress = .32;
  impact = .191;
  band: TransitBandId = DEFAULT_TRANSIT_BAND;
  private scrubbing = false;
  private active = false;
  private width = 1;
  private height = 1;
  private ctx: CanvasRenderingContext2D;
  private events = new AbortController();
  private select: HTMLSelectElement;
  private bandSelect: HTMLSelectElement;
  private time: HTMLInputElement;
  private stellarSurface?: { canvas: HTMLCanvasElement; size: number; band: TransitBandId };
  private curve?: {
    planet: Planet; impact: number; band: TransitBandId; starKm: number; width: number; height: number;
    path: Path2D; window: number; duration: number; maximumDeficit: number; depth: number;
  };

  constructor(private canvas: HTMLCanvasElement, private wake: () => void, private controls: Controls) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    const opts = { signal: this.events.signal };
    this.time = document.querySelector<HTMLInputElement>('#transit-time')!;
    this.select = document.querySelector<HTMLSelectElement>('#transit-planet')!;
    this.bandSelect = document.querySelector<HTMLSelectElement>('#transit-band')!;
    this.impact = controls.planets.find(p => p.id === 'e')?.impactParameter ?? .191;
    document.querySelector<HTMLInputElement>('#transit-impact')!.value = String(this.impact*100);
    for (const p of controls.planets) {
      const option = document.createElement('option');
      option.value = p.id; option.textContent = p.name;
      this.select.append(option);
    }
    this.select.addEventListener('change', () => {
      const planet = controls.planets.find(p => p.id === this.select.value);
      if (planet) {
        controls.select(planet.id as Parameters<Controls['select']>[0]);
        this.impact = planet.impactParameter;
        document.querySelector<HTMLInputElement>('#transit-impact')!.value = String(this.impact*100);
      }
      this.wake();
    }, opts);
    this.bandSelect.addEventListener('change', () => {
      if (TRANSIT_BANDS.some(item => item.id === this.bandSelect.value)) {
        this.band = this.bandSelect.value as TransitBandId;
        this.stellarSurface = undefined;
        this.wake();
      }
    }, opts);
    this.time.addEventListener('input', () => { this.progress = Number(this.time.value)/1000; this.wake(); }, opts);
    this.time.addEventListener('pointerdown', () => { this.scrubbing = true; }, opts);
    this.time.addEventListener('pointerup', () => { this.scrubbing = false; this.wake(); }, opts);
    this.time.addEventListener('pointercancel', () => { this.scrubbing = false; this.wake(); }, opts);
    this.time.addEventListener('keydown', e => { if (['ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(e.key)) this.scrubbing = true; }, opts);
    this.time.addEventListener('keyup', () => { this.scrubbing = false; this.wake(); }, opts);
    this.time.addEventListener('blur', () => { this.scrubbing = false; this.wake(); }, opts);
    document.querySelector<HTMLInputElement>('#transit-impact')!.addEventListener('input', e => {
      this.impact = clamp(Number((e.target as HTMLInputElement).value)/100, 0, 1.2); this.wake();
    }, opts);
    document.querySelector('#transit-replay')!.addEventListener('click', () => { this.progress = 0; this.wake(); }, opts);
    document.querySelector('#transit-play')!.addEventListener('click', () => { controls.toggle(); this.wake(); }, opts);
    document.querySelector('#transit-speed')!.addEventListener('click', () => { controls.speed(); this.wake(); }, opts);
    canvas.addEventListener('pointerdown', e => {
      if (!this.active || e.button !== 0) return;
      const box = canvas.getBoundingClientRect(), y = e.clientY-box.top;
      if (y < this.chart().top-14 || y > this.chart().bottom+25) return;
      canvas.setPointerCapture(e.pointerId); this.scrubbing = true; this.seek(e.clientX-box.left);
    }, opts);
    canvas.addEventListener('pointermove', e => {
      if (this.active && this.scrubbing && canvas.hasPointerCapture(e.pointerId)) this.seek(e.clientX-canvas.getBoundingClientRect().left);
    }, opts);
    for (const e of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(e, () => { this.scrubbing = false; }, opts);
    canvas.addEventListener('keydown', e => {
      if (!this.active) return;
      const step = e.shiftKey ? .05 : .005;
      if (e.key === 'ArrowLeft') this.progress = clamp(this.progress-step, 0, 1);
      else if (e.key === 'ArrowRight') this.progress = clamp(this.progress+step, 0, 1);
      else if (e.key === 'Home') this.progress = 0;
      else if (e.key === 'End') this.progress = 1;
      else if (e.code === 'Space') controls.toggle();
      else return;
      e.preventDefault(); e.stopPropagation(); this.scrubbing = true; this.wake();
    }, opts);
    canvas.addEventListener('keyup', () => { this.scrubbing = false; this.wake(); }, opts);
    canvas.addEventListener('blur', () => { this.scrubbing = false; }, opts);
    window.addEventListener('blur', () => { this.scrubbing = false; }, opts);
  }
  private chart() {
    return { left: this.width < 400 ? 49 : 63, right: this.width-22, top: this.height*.67, bottom: this.height-35 };
  }
  private makeStellarSurface(size: number, bandId: TransitBandId) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const context=canvas.getContext('2d',{willReadFrequently:true})!;
    const image=context.createImageData(size,size), data=image.data;
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
      const nx=(x+.5)/size*2-1, ny=(y+.5)/size*2-1, radius2=nx*nx+ny*ny;
      if(radius2>1) continue;
      const mu=Math.sqrt(1-radius2), intensity=limbDarkenedIntensity(mu,bandId);
      // Small, overlapping cells give the unresolved photosphere a restrained
      // granulation-like appearance. This is an illustration, not a mapped
      // TRAPPIST-1 surface. The published limb-darkening profile alone sets
      // the radial flux used by the photometric model.
      const warp=valueNoise(nx*17+4,ny*17-7);
      const granulation=(valueNoise(nx*49+warp*2,ny*49-warp*3)-.5)*.09
        +(valueNoise(nx*111-2+warp,ny*111+9-warp)-.5)*.052
        +(valueNoise(nx*233+7,ny*233-11)-.5)*.022;
      const brightness=intensity*(1+granulation);
      const offset=(y*size+x)*4;
      data[offset]=Math.min(255,Math.round((224+31*mu)*brightness));
      data[offset+1]=Math.min(255,Math.round((74+78*mu)*brightness));
      data[offset+2]=Math.min(255,Math.round((41+52*mu)*brightness));
      data[offset+3]=255;
    }
    context.putImageData(image,0,0);
    return canvas;
  }
  private drawStellarSurface(g: CanvasRenderingContext2D, cx: number, cy: number, radius: number) {
    const size=Math.max(96,Math.round(radius*2*Math.min(devicePixelRatio||1,2)));
    if(!this.stellarSurface || this.stellarSurface.size!==size || this.stellarSurface.band!==this.band) {
      this.stellarSurface={canvas:this.makeStellarSurface(size,this.band),size,band:this.band};
    }
    const halo=g.createRadialGradient(cx,cy,radius*.84,cx,cy,radius*2.05);
    halo.addColorStop(0,'#ff783c48');halo.addColorStop(.44,'#f0552820');halo.addColorStop(1,'#eb491100');
    g.fillStyle=halo;g.fillRect(cx-radius*2.05,cy-radius*2.05,radius*4.1,radius*4.1);
    g.save();g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
    g.drawImage(this.stellarSurface.canvas,cx-radius,cy-radius,radius*2,radius*2);
    g.strokeStyle='#ffbd8b9c';g.lineWidth=Math.max(.7,radius*.006);
    g.beginPath();g.arc(cx,cy,radius-.5,0,TAU);g.stroke();g.restore();
  }
  private seek(x: number) {
    const c = this.chart(); this.progress = clamp((x-c.left)/Math.max(1,c.right-c.left), 0, 1); this.wake();
  }
  show(value: boolean) {
    this.active = value;
    document.getElementById('transit-layout')!.hidden = !value;
    if (!value) this.scrubbing = false;
  }
  restore(progress: number, impact: number, bandId: string | null = DEFAULT_TRANSIT_BAND) {
    this.progress = Number.isFinite(progress) ? clamp(progress, 0, 1) : .32;
    this.impact = Number.isFinite(impact) ? clamp(impact, 0, 1.2) : .191;
    this.band = TRANSIT_BANDS.some(item => item.id === bandId) ? bandId as TransitBandId : DEFAULT_TRANSIT_BAND;
    document.querySelector<HTMLInputElement>('#transit-impact')!.value = String(this.impact*100);
    this.bandSelect.value = this.band;
    this.stellarSurface = undefined;
  }
  step(dt: number, speed: number, playing: boolean) {
    if (playing && !this.scrubbing) this.progress = (this.progress+clamp(dt,0,.1)/22*speed)%1;
  }
  private lightCurve(p: Planet, starKm: number) {
    const cached = this.curve;
    if (cached && cached.planet === p && cached.impact === this.impact && cached.band === this.band && cached.starKm === starKm
      && cached.width === this.width && cached.height === this.height) return cached;
    const c = this.chart(), window = transitWindowHours(p,starKm);
    const center = transitExposureSample(p,starKm,0,this.impact,this.band);
    const depth = Math.max(center.deficit*1.22,center.k*center.k*.24);
    const path = new Path2D();
    // The observation geometry stays fixed while its time cursor moves.
    // Rebuild the curve only for a new planet, impact parameter or viewport.
    for (let i=0;i<=320;i++) {
      const x = c.left+(c.right-c.left)*i/320;
      const flux = transitExposureSample(p,starKm,(i/320-.5)*window,this.impact,this.band).flux;
      const y = c.top+(1-flux)/depth*(c.bottom-c.top);
      if(i) path.lineTo(x,y); else path.moveTo(x,y);
    }
    return this.curve = { planet:p, impact:this.impact, band:this.band, starKm, width:this.width, height:this.height,
      path, window, duration:transitDurationHours(p,starKm,this.impact), maximumDeficit:center.deficit, depth };
  }
  render(p: Planet, playing: boolean, speed: number) {
    const g = this.ctx, w = this.width = Math.max(1,this.canvas.clientWidth), h = this.height = Math.max(1,this.canvas.clientHeight);
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(w*ratio) || this.canvas.height !== Math.round(h*ratio)) {
      this.canvas.width = Math.round(w*ratio); this.canvas.height = Math.round(h*ratio);
    }
    g.setTransform(this.canvas.width/w,0,0,this.canvas.height/h,0,0);
    const starKm = this.controls.starKm;
    const curve = this.lightCurve(p,starKm);
    const time = (this.progress-.5)*curve.window, s = transitExposureSample(p,starKm,time,this.impact,this.band);
    g.fillStyle = '#050a12'; g.fillRect(0,0,w,h);
    const text = (str: string, x: number, y: number, size=12, color='#c4d0e2', align: CanvasTextAlign='left') => {
      g.fillStyle=color; g.textAlign=align; g.font=`${size}px "Microsoft YaHei",sans-serif`; g.fillText(str,x,y);
    };
    const r = Math.max(18,Math.min(w*.235,h*.20)), cx=w*.5, cy=h*(h>310?.30:.35);
    this.drawStellarSurface(g,cx,cy,r);
    g.strokeStyle='#cbd7e455';g.setLineDash([4,5]);g.beginPath();
    g.moveTo(Math.max(12,cx-r*1.8),cy-this.impact*r);g.lineTo(Math.min(w-12,cx+r*1.8),cy-this.impact*r);g.stroke();g.setLineDash([]);
    const px=cx+s.x*r,py=cy-s.y*r;
    if (s.front && px>-r && px<w+r) {
      g.fillStyle='#05070c';g.beginPath();g.arc(px,py,r*s.k,0,TAU);g.fill();
      g.strokeStyle='#ffcfaa95';g.lineWidth=Math.max(.65,r*.004);g.stroke();
    }
    const wavelength=TRANSIT_BANDS.find(item=>item.id===this.band)!.shortLabel;
    text(p.name+' · M8V '+this.controls.starTempK+' K · '+wavelength,16,25,w<400?12:16,'#edf3ff');
    if (w>650 && h>420) this.orbitInset(p,s.angle,w-89,h*.3,text);
    if (h>310) {
      text('恒星与行星圆面同尺度 · '+SPITZER_EXPOSURE_MINUTES.toFixed(2)+' min 曝光',cx,cy+r+19,11,'#d2c0b5','center');
      text(s.stage,cx,h*.59,12,p.accent,'center');
    } else text('同尺度',w-14,25,10,'#b6c2d5','right');
    const c=this.chart(), depth=curve.depth;
    const sy=(f:number)=>c.top+(1-f)/depth*(c.bottom-c.top);
    g.strokeStyle='#dbe4f02a';g.lineWidth=1;
    for (const f of [1,1-depth/2,1-depth]) {
      g.beginPath();g.moveTo(c.left,sy(f));g.lineTo(c.right,sy(f));g.stroke();
      text((f*100).toFixed(2),c.left-7,sy(f)+4,10,'#a8b7cc','right');
    }
    text('相对亮度 %',c.left,c.top-15,11);
    g.strokeStyle=p.accent;g.lineWidth=2;g.stroke(curve.path);
    const contacts=transitContactsHours(p,starKm,this.impact);
    if(contacts) {
      const marks=[['T1',contacts.first],['T2',contacts.second],['T3',contacts.third],['T4',contacts.fourth]] as const;
      marks.forEach(([label,hour],index)=>{
        if(hour===null || Math.abs(hour)>curve.window/2)return;
        const markX=c.left+(hour/curve.window+.5)*(c.right-c.left);
        g.strokeStyle='#f4c18a42';g.lineWidth=1;g.setLineDash([2,4]);
        g.beginPath();g.moveTo(markX,c.top);g.lineTo(markX,c.bottom);g.stroke();g.setLineDash([]);
        if(w>=500)text(label,markX,c.top+12+(index%2)*12,9,'#d8b895','center');
      });
    }
    const x=c.left+(c.right-c.left)*this.progress;
    g.strokeStyle='#f1f6ff88';g.lineWidth=1;g.beginPath();g.moveTo(x,c.top-5);g.lineTo(x,c.bottom);g.stroke();
    g.fillStyle='#fff';g.beginPath();g.arc(x,sy(s.flux),4,0,TAU);g.fill();
    for (const f of [0,.5,1]) text(((f-.5)*curve.window).toFixed(1)+' h',c.left+(c.right-c.left)*f,c.bottom+21,10,'#b6c2d5','center');
    const set = (id:string,value:string) => { const e=document.getElementById(id)!;if(e.textContent!==value)e.textContent=value; };
    const attribute = (e:HTMLElement,name:string,value:string) => { if(e.getAttribute(name)!==value)e.setAttribute(name,value); };
    if (!this.scrubbing) this.time.value=String(Math.round(this.progress*1000));
    attribute(this.time,'aria-valuetext',time.toFixed(2)+' 小时，'+s.stage);
    attribute(document.getElementById('transit-impact')!,'aria-valuetext',this.impact.toFixed(3)+' 倍恒星半径');
    this.select.value=p.id;
    set('transit-time-value',(time>=0?'+':'')+time.toFixed(2)+' h');
    set('transit-depth',(s.deficit*1e6).toFixed(0)+' ppm');
    const duration=curve.duration;
    set('transit-duration',duration>0?(duration*60).toFixed(1)+' 分钟':'无凌星');
    set('transit-impact-value',this.impact.toFixed(3)+' R★');
    set('transit-stage',s.stage);
    set('transit-max-depth',(curve.maximumDeficit*1e6).toFixed(0)+' ppm');
    set('transit-play',playing?'暂停':'继续');
    attribute(document.getElementById('transit-play')!,'aria-pressed',String(!playing));
    set('transit-speed',speed+'×');
    set('transit-rate','演示加速 · 1 秒 ≈ '+(curve.window*60/22*speed).toFixed(1)+' 分钟');
  }
  private orbitInset(p: Planet, angle: number, x: number, y: number, text: (s:string,x:number,y:number,size?:number,color?:string,align?:CanvasTextAlign)=>void) {
    const g=this.ctx, r=47;
    g.strokeStyle='#7285a14a';g.lineWidth=1;g.beginPath();g.arc(x,y,r,0,TAU);g.stroke();
    g.fillStyle='#fca873';g.beginPath();g.arc(x,y,4,0,TAU);g.fill();
    g.setLineDash([3,5]);g.beginPath();g.moveTo(x,y);g.lineTo(x,y+r+18);g.stroke();g.setLineDash([]);
    g.fillStyle=p.accent;g.beginPath();g.arc(x+Math.sin(angle)*r,y+Math.cos(angle)*r,3,0,TAU);g.fill();
    text('轨道俯视',x,y-r-17,10,'#b6c2d5','center');
    text('观测方向 ↓',x,y+r+33,10,'#b6c2d5','center');
    text('星体放大',x,y+r+49,9,'#92a2b9','center');
  }
  dispose() { this.events.abort(); }
}
