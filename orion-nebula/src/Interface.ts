import { createIcons, createElement, Camera, Expand, Info, MapPin, Pause, Play, SlidersHorizontal, X } from 'lucide';
import { cruiseCaptions } from './Camera';
import { Vector3, type PerspectiveCamera } from 'three';
import { LANDMARKS, type LandmarkId } from './Landmarks';
import { REFERENCE_WIDTH, referencePosition } from './Field';
import { CATALOG_DISCLAIMER, CATALOG_STARS, FULL_MOON_ARCMIN, HEIC0601A_PLATE, getCatalogStar, type CatalogStarId } from './CatalogStars';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MOON_MARIA_PATHS = [
  'M -82 -18 C -76 -48, -50 -62, -34 -42 C -26 -24, -44 -2, -48 16 C -54 34, -76 38, -84 14 C -88 2, -86 -8, -82 -18 Z',
  'M -54 -52 C -38 -72, -6 -72, 2 -50 C 6 -34, -10 -18, -30 -20 C -50 -22, -62 -36, -54 -52 Z',
  'M -44 -74 C -18 -84, 22 -84, 48 -68 C 44 -60, 18 -72, -16 -72 C -32 -72, -42 -66, -44 -74 Z',
  'M 8 -54 C 24 -64, 46 -56, 48 -36 C 50 -18, 34 -8, 16 -14 C 2 -20, -2 -42, 8 -54 Z',
  'M 14 -12 C 32 -18, 56 -12, 62 6 C 66 22, 46 32, 26 24 C 12 18, 6 0, 14 -12 Z',
  'M 54 14 C 70 10, 82 22, 76 40 C 70 52, 52 50, 46 36 C 42 26, 46 18, 54 14 Z',
  'M 30 28 C 42 24, 52 34, 46 46 C 40 54, 26 50, 24 40 C 22 34, 24 30, 30 28 Z',
  'M 66 -32 C 78 -36, 88 -24, 84 -10 C 80 0, 66 0, 62 -12 C 58 -22, 60 -28, 66 -32 Z',
  'M -52 24 C -36 16, -12 22, -8 38 C -4 52, -24 58, -42 52 C -58 46, -62 32, -52 24 Z',
] as const;

function svgEl(tag: string, attrs: Record<string, string>, text?: string) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
}

const vistaCredit = 'ESO/J. Emerson/VISTA. Acknowledgment: Cambridge Astronomical Survey Unit';
const creditLicense = 'CC BY 4.0';
const byId = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
import { QUALITY_PRESETS, type Quality, type ManualQuality } from './Quality';

export class NebulaUI{
 private events=new AbortController();
 private active:string|null=null;
 private noticeTimer=0;
 private playing:boolean|null=null;
 private selected?:LandmarkId;
 private selectedStar?:CatalogStarId;
 private pinsVisible=true;
 private moonRefVisible=false;
 private catalogStarsVisible=false;
 private briefOpener?:HTMLElement;
 private starOpener?:HTMLElement;
 private lastBand='';
 private readonly optical=byId('interface').querySelector<HTMLAnchorElement>('.image-credit a')!;
 private readonly infrared=document.createElement('a');
 private readonly pins=new Map<LandmarkId,HTMLButtonElement>();
 private readonly starPins=new Map<CatalogStarId,HTMLButtonElement>();
 private readonly dividerLayout=new ResizeObserver(()=>{
  const host=byId('interface');
  const dock=host.querySelector('.dock')!.getBoundingClientRect();
  const brief=byId('landmark-brief').getBoundingClientRect();
  const bounds=host.getBoundingClientRect();
  const middle=bounds.left+bounds.width*.5;
  host.style.setProperty('--dock-height',dock.height+'px');
  host.style.setProperty('--brief-clearance',(brief.height+8)+'px');
  host.classList.toggle('brief-crosses-divider',brief.left<middle&&brief.right>middle);
 });
 constructor(private actions:UIActions){
  this.optical.dataset.bandCredit='optical';
  this.optical.append(' · '+creditLicense);
  this.infrared.dataset.bandCredit='infrared';
  this.infrared.href='https://www.eso.org/public/images/eso1006a/';
  this.infrared.target='_blank';this.infrared.rel='noreferrer';
  this.infrared.textContent=vistaCredit+' · '+creditLicense;
  this.infrared.hidden=true;
  this.optical.after(this.infrared);
  this.dividerLayout.observe(byId('interface'));
  this.dividerLayout.observe(byId('interface').querySelector('.dock')!);
  this.dividerLayout.observe(byId('landmark-brief'));
  document.querySelector('.science-credits')!.append(this.optical.cloneNode(true),this.infrared.cloneNode(true));
  for(const target of LANDMARKS){
   const option=document.createElement('button');
   option.className='icon-button text-button';
   option.textContent=target.name;option.dataset.landmark=target.id;
   byId('landmark-options').append(option);
   const pin=document.createElement('button');
   pin.className='orion-pin icon-button';pin.dataset.pin=target.id;
   pin.setAttribute('aria-label',target.name);
   pin.innerHTML='<i data-lucide="map-pin" aria-hidden="true"></i><span></span>';
   pin.querySelector('span')!.textContent=target.name;pin.hidden=true;
   byId('orion-pins').append(pin);
   this.pins.set(target.id,pin);
  }
  for(const star of CATALOG_STARS){
   const option=document.createElement('button');
   option.type='button';
   option.className='icon-button text-button catalog-star-option';
   option.dataset.catalogStar=star.id;
   option.setAttribute('aria-pressed','false');
   const title=document.createElement('span');title.className='star-opt-name';title.textContent=star.name;
   const meta=document.createElement('span');meta.className='star-opt-meta';meta.textContent=`${star.spectralType.split(' ')[0]} · V ${star.vMag.toFixed(2)}`;
   option.append(title,meta);
   byId('catalog-stars-list').append(option);

   const marker=document.createElement('button');
   marker.type='button';
   marker.className=`orion-star-pin icon-button spectral-${star.spectralClass.toLowerCase()}`;
   marker.dataset.starPin=star.id;
   marker.setAttribute('aria-label',`认证亮星 ${star.name}（${star.spectralType}，V=${star.vMag.toFixed(2)}）`);
   marker.setAttribute('aria-pressed','false');
   const dot=document.createElement('span');dot.className='star-reticle-dot';dot.setAttribute('aria-hidden','true');
   const label=document.createElement('span');label.className='star-reticle-label';label.textContent=star.name;
   marker.append(dot,label);
   marker.hidden=true;
   byId('orion-star-markers').append(marker);
   this.starPins.set(star.id,marker);

   if(star.trapezium){
    const chip=document.createElement('button');
    chip.type='button';
    chip.className='icon-button text-button star-sibling-btn';
    chip.dataset.trapeziumStar=star.id;
    chip.setAttribute('aria-pressed','false');
    chip.textContent=star.name.replace(' Ori ',' ');
    chip.setAttribute('aria-label',`切换到 ${star.name}`);
    byId('star-card-trapezium').append(chip);
   }
  }
  byId('star-card-disclaimer').textContent=CATALOG_DISCLAIMER;
  createIcons({icons:{Camera,Expand,Info,MapPin,Pause,Play,SlidersHorizontal,X}});this.bind();}
 private bind(){
  const signal=this.events.signal;
  const click=(id:string,fn:()=>void)=>document.getElementById(id)!.addEventListener('click',fn,{signal});
  click('cruise-button',()=>this.actions.cruise());
  click('capture-button',()=>this.actions.capture());
  click('settings-button',()=>this.togglePanel('settings'));
  click('quality-button',()=>this.togglePanel('settings','quality-button'));
  click('science-button',()=>this.togglePanel('science'));
  click('bands-button',()=>this.togglePanel('bands'));
  click('landmarks-button',()=>this.togglePanel('landmarks'));
  click('share-button',()=>{this.closePanel();this.actions.share();});
  click('close-brief',()=>this.closeBrief());
  click('band-split',()=>this.actions.toggleSplit());
  click('show-pins',()=>{
   this.pinsVisible=!this.pinsVisible;byId('show-pins').setAttribute('aria-pressed',String(this.pinsVisible));
   this.actions.refresh();
  });
  click('measure-button',()=>{
   this.closePanel(false);
   this.actions.toggleRuler();
  });
  click('moon-ref-button',()=>{
   this.closePanel(false);
   this.actions.toggleMoonRef();
  });
  click('orion-moon-close',()=>this.actions.toggleMoonRef(false));
  click('catalog-stars-button',()=>{
   this.closePanel(false);
   this.actions.toggleCatalogStars();
  });
  click('close-star-card',()=>this.closeStarCard());
  click('star-prev',()=>this.stepStar(-1,byId('star-prev')));
  click('star-next',()=>this.stepStar(1,byId('star-next')));
  click('orion-ruler-close',()=>this.actions.toggleRuler(false));
  click('orion-ruler-clear',()=>this.actions.clearRuler());
  for(const btn of document.querySelectorAll<HTMLButtonElement>('[data-orion-preset]')){
   btn.addEventListener('click',()=>this.actions.rulerPreset(btn.dataset.orionPreset as 'bar'|'m43'),{signal});
  }
  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-catalog-star],[data-star-pin],[data-trapezium-star]')){
   button.addEventListener('click',()=>{
    const id=(button.dataset.catalogStar??button.dataset.starPin??button.dataset.trapeziumStar) as CatalogStarId;
    this.closePanel(false);
    const opener=button.dataset.starPin?button:byId('landmarks-button');
    this.actions.selectStar(id,opener);
   },{signal});
  }
  byId<HTMLSelectElement>('band-mode').addEventListener('change',event=>{
   this.actions.band(Number((event.target as HTMLSelectElement).value));
  },{signal});
  byId<HTMLInputElement>('infrared').addEventListener('input',event=>{
   this.actions.band((event.target as HTMLInputElement).valueAsNumber);
  },{signal});
  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-landmark],[data-pin]')){
   button.addEventListener('click',()=>{
    const id=(button.dataset.landmark??button.dataset.pin) as LandmarkId;
    this.closePanel(false);this.actions.landmark(id,button.dataset.pin?button:byId('landmarks-button'));
   },{signal});
  }
  click('fullscreen-button',()=>{void(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>this.notice('当前浏览器不支持全屏'));});
  document.addEventListener('fullscreenchange',()=>{
   const button=document.getElementById('fullscreen-button')!,label=document.fullscreenElement?'退出全屏':'全屏';
   button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(Boolean(document.fullscreenElement)));
   button.querySelector('span')!.textContent=label;
  },{signal});
  for(const button of document.querySelectorAll('.close-panel'))button.addEventListener('click',()=>this.closePanel(),{signal});
  byId('interface').addEventListener('focusin',event=>{
   const target=event.target as HTMLElement;
   if(target.matches(':focus-visible')&&target.closest('.panel')&&!target.closest('.panel-header')){
    target.scrollIntoView({block:'nearest',inline:'nearest'});
   }
  },{signal});
  document.querySelector<HTMLSelectElement>('#quality')!.addEventListener('change',e=>this.actions.quality((e.target as HTMLSelectElement).value as Quality),{signal});
  for(const id of ['exposure','stars'] as const)document.getElementById(id)!.addEventListener('input',e=>{
   const value=Number((e.target as HTMLInputElement).value);
   document.getElementById(id+'-value')!.textContent=value.toFixed(2);this.actions[id](value);
  },{signal});
  document.addEventListener('keydown',e=>{
   if(document.querySelector('dialog[open]'))return;
   if(e.key==='Escape'){
    if(this.active){e.preventDefault();this.closePanel();return;}
    if(!byId('star-card').hidden){e.preventDefault();this.closeStarCard();return;}
    if(!byId('orion-ruler-hud').hidden){e.preventDefault();this.actions.toggleRuler(false);return;}
    if(!byId('landmark-brief').hidden){e.preventDefault();this.closeBrief();return;}
    if(!byId('orion-moon-hud').hidden){e.preventDefault();this.actions.toggleMoonRef(false);return;}
   }
   if(e.key==='Tab'&&this.active){
    const focusable=Array.from(byId(this.active+'-panel').querySelectorAll<HTMLElement>('button,a,input,select'))
     .filter(node=>!node.closest('[hidden]'));
    const first=focusable[0],last=focusable.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
    if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
    return;
   }
   if((e.target as HTMLElement).closest('input,select,textarea,button,a')||e.ctrlKey||e.metaKey||e.altKey)return;
   if(e.code==='Space'||e.key.toLowerCase()==='c'){e.preventDefault();this.actions.cruise();}
   if(e.key.toLowerCase()==='i')this.actions.switchBand();
   if(e.key.toLowerCase()==='m')this.actions.toggleRuler();
   if(e.key.toLowerCase()==='l')this.actions.toggleMoonRef();
   if(e.key.toLowerCase()==='s')this.actions.toggleCatalogStars();
   if(e.key.toLowerCase()==='r')this.actions.landmark('overview');
   if(e.key==='+'||e.key==='=')this.actions.zoom(1.19);
   if(e.key==='-')this.actions.zoom(1/1.19);
   const index=Number(e.key)-1;
   if(e.key.length===1&&LANDMARKS[index])this.actions.landmark(LANDMARKS[index].id);
  },{signal});
  document.addEventListener('pointerdown',e=>{
   if(this.active&&!(e.target as HTMLElement).closest('.panel,[aria-controls$="-panel"]'))this.closePanel(false);
  },{signal});
 }
 private opener='';
 private projectedCamera?:PerspectiveCamera;
 private projectedTarget?:Vector3;
 private stepStar(delta:number,opener:HTMLElement){
  const idx=Math.max(0,CATALOG_STARS.findIndex(s=>s.id===this.selectedStar));
  const next=CATALOG_STARS[(idx+delta+CATALOG_STARS.length)%CATALOG_STARS.length];
  this.actions.selectStar(next.id,opener);
 }
 private togglePanel(name:string,opener=name+'-button'){
  const open=this.active!==name;this.closePanel(false);
  if(open){
   this.active=name;document.getElementById(name+'-panel')!.hidden=false;
   this.opener=opener;
   document.getElementById(name+'-button')!.setAttribute('aria-expanded','true');
   if(name==='settings')document.getElementById('quality-button')!.setAttribute('aria-expanded','true');
   this.actions.refresh();
   if(opener==='quality-button')document.getElementById('quality')!.focus();
   else document.getElementById(name+'-panel')!.querySelector<HTMLButtonElement>('button')!.focus();
  }
 }
 private closePanel(focus=true){
  if(!this.active)return;
  const name=this.active;this.active=null;document.getElementById(name+'-panel')!.hidden=true;
  document.getElementById(name+'-button')!.setAttribute('aria-expanded','false');
  if(name==='settings')document.getElementById('quality-button')!.setAttribute('aria-expanded','false');
  if(focus)document.getElementById(this.opener)!.focus();
  this.actions.refresh();
 }
 sync(playing:boolean,shot:number,mode:Quality,quality:ManualQuality,fps:number){
  if(this.playing!==playing){
   this.playing=playing;
   const button=document.getElementById('cruise-button')!,label=playing?'暂停巡游':'继续巡游';
   button.setAttribute('aria-label',label);button.dataset.tip=label;
   const text=document.createElement('span');text.textContent=label;
   button.replaceChildren(createElement(playing?Pause:Play),text);
   button.setAttribute('aria-pressed',String(playing));
  }
  const caption=cruiseCaptions[shot];
  const star=getCatalogStar(this.selectedStar);
  document.getElementById('live-status')!.textContent=playing?'自动巡游中':star?`认证亮星 · ${star.name}`:this.selected?'地标跟随':'巡游已暂停';
  document.getElementById('view-index')!.textContent=playing?caption[0]:'M42 / M43';
  document.getElementById('view-description')!.textContent=playing?caption[1]:star?`${star.name} · ${star.spectralType}`:LANDMARKS.find(item=>item.id===this.selected)?.name??'自由观测';
  const label=(mode==='auto'?'自动 · ':'')+QUALITY_PRESETS[quality].label;
  document.getElementById('quality-value')!.textContent=label;
  document.getElementById('quality-button')!.textContent='画质 · '+label;
  document.getElementById('fps-value')!.textContent=playing?(fps?fps.toFixed(0):'测量中'):'已暂停';
 }
 creditLines(band:number,split:boolean){
  return [
   split||band<1?this.optical.textContent:null,
   split||band>0?this.infrared.textContent:null,
  ].filter((value):value is string=>Boolean(value));
 }
 updateBand(band:number,split:boolean){
  const signature=`${band}/${split}`;
  if(signature===this.lastBand)return;
  this.lastBand=signature;
  byId<HTMLInputElement>('infrared').value=String(band);
  byId('infrared-value').textContent=Math.round(band*100)+'%';
  byId<HTMLSelectElement>('band-mode').value=String(band===0||band===1?band:.5);
  byId('band-split').setAttribute('aria-pressed',String(split));
  byId('band-divider').hidden=!split;
  byId('science-optical').hidden=band===1&&!split;
  byId('science-infrared').hidden=band===0&&!split;
  document.querySelectorAll<HTMLElement>('[data-band-credit="optical"]').forEach(el=>{el.hidden=band===1&&!split;});
  document.querySelectorAll<HTMLElement>('[data-band-credit="infrared"]').forEach(el=>{el.hidden=band===0&&!split;});
  byId('bands-button').textContent=split?'波段对照':band===0?'可见光':band===1?'近红外':'双波段';
  byId('bands-button').setAttribute('aria-label','观测波段 · '+byId('bands-button').textContent);
  byId('interface').classList.toggle('dual-credit',split||(band>0&&band<1));
 }
 showBrief(id:LandmarkId,opener?:HTMLElement,focus=false){
  const location=LANDMARKS.find(item=>item.id===id)!;
  this.selected=id;
  this.briefOpener=opener;
  byId('landmark-title').textContent=location.name;
  byId('landmark-detail').textContent=location.detail;
  byId('landmark-band').textContent=location.band;
  const source=byId<HTMLAnchorElement>('landmark-source');
  source.href=location.source;source.textContent=location.reference;
  byId('landmark-brief').hidden=false;
  if(focus)byId('close-brief').focus({preventScroll:true});
 }
 closeBrief(focus=true,clear=false){
  if(byId('landmark-brief').hidden&&!clear)return;
  byId('landmark-brief').hidden=true;
  if(clear)this.selected=undefined;
  if(focus){
   const opener=this.briefOpener;
   // A pin can be hidden under its own brief. Lay it out again before choosing
   // where focus returns, once the brief's rectangle is gone.
   if(opener?.dataset.pin&&this.projectedCamera)this.project(this.projectedCamera,this.projectedTarget);
   (opener?.getClientRects().length?opener:byId('landmarks-button')).focus();
  }
  this.actions.refresh();
 }
 setMoonRef(active:boolean){
  this.moonRefVisible=active;
  byId('moon-ref-button').setAttribute('aria-pressed',String(active));
  byId('orion-moon-hud').hidden=!active;
  byId('orion-moon-svg').toggleAttribute('hidden',!active);
  if(!active)byId('orion-moon-svg').replaceChildren();
 }
 setCatalogStars(active:boolean){
  this.catalogStarsVisible=active;
  byId('catalog-stars-button').setAttribute('aria-pressed',String(active));
  byId('catalog-stars-section').hidden=!active;
  byId('orion-stars-svg').toggleAttribute('hidden',!active);
  byId('orion-star-markers').hidden=!active;
  if(!active){
   byId('orion-stars-svg').replaceChildren();
   for(const pin of this.starPins.values())pin.hidden=true;
   this.closeStarCard(false,true);
  }
 }
 showStarCard(id:CatalogStarId,opener?:HTMLElement,focus=false){
  const star=getCatalogStar(id);
  if(!star)return;
  this.selectedStar=id;
  if(opener)this.starOpener=opener;
  byId('star-card-kicker').textContent=star.gaiaId?`${star.designation} · ${star.gaiaId}`:star.designation;
  byId('star-card-title').textContent=star.name;
  byId('star-card-spec').textContent=star.spectralType;
  byId('star-card-mag').textContent=star.vMagNote?`V = ${star.vMag.toFixed(2)}（${star.vMagNote}）`:`V = ${star.vMag.toFixed(2)}`;
  byId('star-card-coords').textContent=`${star.raText}  /  ${star.decText}`;
  byId('star-card-distance').textContent=star.distanceRef;
  byId('star-card-role').textContent=star.role;
  const source=byId<HTMLAnchorElement>('star-card-source');
  source.href=star.simbadUrl;
  byId('star-card-trapezium').hidden=!star.trapezium;
  for(const chip of document.querySelectorAll<HTMLButtonElement>('[data-trapezium-star]')){
   chip.setAttribute('aria-pressed',String(chip.dataset.trapeziumStar===id));
  }
  for(const option of document.querySelectorAll<HTMLButtonElement>('[data-catalog-star]')){
   option.setAttribute('aria-pressed',String(option.dataset.catalogStar===id));
  }
  byId('star-card').hidden=false;
  if(focus)byId('close-star-card').focus({preventScroll:true});
 }
 closeStarCard(focus=true,clear=false){
  const wasOpen=!byId('star-card').hidden;
  if(!wasOpen&&!clear)return;
  byId('star-card').hidden=true;
  if(clear){
   this.selectedStar=undefined;
   for(const option of document.querySelectorAll<HTMLButtonElement>('[data-catalog-star]'))option.setAttribute('aria-pressed','false');
  }
  if(focus&&wasOpen){
   const opener=this.starOpener;
   if(opener?.dataset.starPin&&this.projectedCamera)this.project(this.projectedCamera,this.projectedTarget);
   (opener?.getClientRects().length?opener:byId('landmarks-button')).focus();
  }
  this.actions.refresh();
 }
 private renderMoonOverlay(width:number,height:number,pixelsPerArcmin:number){
  const svg=byId('orion-moon-svg') as unknown as SVGSVGElement;
  if(!this.moonRefVisible){svg.replaceChildren();return;}
  const moonDiamPx=FULL_MOON_ARCMIN*pixelsPerArcmin;
  const r=moonDiamPx/2;
  const cx=width/2,cy=height/2;
  svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
  const nodes:SVGElement[]=[];
  const defs=svgEl('defs',{});
  const clip=svgEl('clipPath',{id:'orion-moon-clip'});
  clip.append(svgEl('circle',{cx:'0',cy:'0',r:'100'}));
  defs.append(clip);
  nodes.push(defs);

  // Subtle monochrome nearside lunar maria silhouette (North up, Celestial East left)
  const mariaGroup=svgEl('g',{transform:`translate(${cx.toFixed(1)},${cy.toFixed(1)}) scale(${(r/100).toFixed(4)})`,'clip-path':'url(#orion-moon-clip)'});
  mariaGroup.append(svgEl('circle',{cx:'0',cy:'0',r:'100',fill:'rgba(218,230,246,0.045)'}));
  for(const d of MOON_MARIA_PATHS){
   mariaGroup.append(svgEl('path',{d,fill:'rgba(176,196,222,0.105)'}));
  }
  mariaGroup.append(svgEl('circle',{cx:'-14',cy:'64',r:'3.1',fill:'rgba(240,246,255,0.14)'}));
  nodes.push(mariaGroup);

  // Exact 1x Full Moon outer circle (31.1')
  nodes.push(svgEl('circle',{
   cx:cx.toFixed(1),cy:cy.toFixed(1),r:r.toFixed(1),
   fill:'none',stroke:'rgba(228,238,250,0.74)','stroke-width':'1.5','stroke-dasharray':'8 5',
  }));
  // Cardinal ticks on the 1x Full Moon ring
  for(const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0]] as const){
   const x1=cx+dx*(r-7),y1=cy+dy*(r-7),x2=cx+dx*(r+7),y2=cy+dy*(r+7);
   if(x1>=-20&&x1<=width+20&&y1>=-20&&y1<=height+20){
    nodes.push(svgEl('line',{x1:x1.toFixed(1),y1:y1.toFixed(1),x2:x2.toFixed(1),y2:y2.toFixed(1),stroke:'rgba(244,247,252,0.82)','stroke-width':'1.4'}));
   }
  }
  // In-frame rim badge for 1x Full Moon
  const badgeY=Math.max(88,Math.min(height-160,cy-r-16));
  const pillText=`满月 31.1′（M42 全幅 30.03′）`;
  const pillW=Math.min(width-24,218);
  nodes.push(
   svgEl('rect',{x:(cx-pillW/2).toFixed(1),y:(badgeY-12).toFixed(1),width:pillW.toFixed(1),height:'24',rx:'12',fill:'rgba(6,10,18,0.86)',stroke:'rgba(228,238,250,0.52)','stroke-width':'1'}),
   svgEl('text',{x:cx.toFixed(1),y:(badgeY+4).toFixed(1),fill:'#f2f6fc','font-size':'11','font-family':'ui-monospace,Consolas,monospace','text-anchor':'middle'},pillText),
  );

  // When zoomed in so 1x Full Moon exceeds the frame, draw a dashed 1/4 Moon (7.8') helper ring
  if(r>Math.min(width,height)*.52){
   const qr=r/4;
   nodes.push(svgEl('circle',{
    cx:cx.toFixed(1),cy:cy.toFixed(1),r:qr.toFixed(1),
    fill:'none',stroke:'rgba(252,85,59,0.68)','stroke-width':'1.2','stroke-dasharray':'4 4',
   }));
   const qy=Math.max(118,Math.min(height-160,cy+qr+16));
   nodes.push(
    svgEl('rect',{x:(cx-66).toFixed(1),y:(qy-11).toFixed(1),width:'132',height:'22',rx:'11',fill:'rgba(6,10,18,0.86)',stroke:'rgba(252,85,59,0.58)','stroke-width':'1'}),
    svgEl('text',{x:cx.toFixed(1),y:(qy+4).toFixed(1),fill:'#ffe3dc','font-size':'10.5','font-family':'ui-monospace,Consolas,monospace','text-anchor':'middle'},'1/4 满月 · 7.8′'),
   );
  }
  svg.replaceChildren(...nodes);
  const viewWidthArcmin=width/Math.max(1e-3,pixelsPerArcmin);
  byId('orion-moon-live').textContent=`当前画面横跨约 ${viewWidthArcmin.toFixed(1)}′（约为满月直径的 ${(viewWidthArcmin/FULL_MOON_ARCMIN).toFixed(2)}×）`;
 }
 project(camera:PerspectiveCamera,target?:Vector3){
  this.projectedCamera=camera;
  this.projectedTarget=target;
  const width=innerWidth,height=innerHeight;
  const taken=Array.from(document.querySelectorAll<HTMLElement>('.topbar,.dock,.panel,.scene-title,.view-caption,.image-credit,#orion-scale'))
   .filter(el=>!el.hidden&&el.getClientRects().length).map(el=>el.getBoundingClientRect());
  const starSvg=byId('orion-stars-svg') as unknown as SVGSVGElement;
  if(!this.catalogStarsVisible||this.active){
   starSvg.replaceChildren();
   for(const pin of this.starPins.values())pin.hidden=true;
  }else{
   starSvg.setAttribute('viewBox',`0 0 ${width} ${height}`);
   const reticleNodes:SVGElement[]=[];
   const sortedStars=CATALOG_STARS.slice().sort((a,b)=>{
    const selDiff=Number(b.id===this.selectedStar)-Number(a.id===this.selectedStar);
    return selDiff||a.priority-b.priority;
   });
   for(const star of sortedStars){
    const pin=this.starPins.get(star.id)!;
    const xyz=new Vector3(...referencePosition(star.u,star.v,star.z)).project(camera);
    const x=(.5+.5*xyz.x)*width,y=(.5-.5*xyz.y)*height;
    if(x<14||x>width-14||y<16||y>height-16||xyz.z>1){pin.hidden=true;continue;}
    const isSel=star.id===this.selectedStar;
    const color=isSel?'#fc3d21':star.spectralClass==='O'?'#8ec8ff':star.spectralClass==='B'?'#cfe2ff':'#eef3ff';
    const rIn=isSel?9:6,rOut=isSel?18:13;
    const g=svgEl('g',{stroke:color,'stroke-width':isSel?'1.7':'1.2',opacity:isSel?'1':'0.88'});
    g.append(
     svgEl('line',{x1:(x-rOut).toFixed(1),y1:y.toFixed(1),x2:(x-rIn).toFixed(1),y2:y.toFixed(1)}),
     svgEl('line',{x1:(x+rIn).toFixed(1),y1:y.toFixed(1),x2:(x+rOut).toFixed(1),y2:y.toFixed(1)}),
     svgEl('line',{x1:x.toFixed(1),y1:(y-rOut).toFixed(1),x2:x.toFixed(1),y2:(y-rIn).toFixed(1)}),
     svgEl('line',{x1:x.toFixed(1),y1:(y+rIn).toFixed(1),x2:x.toFixed(1),y2:(y+rOut).toFixed(1)}),
    );
    if(isSel){
     g.append(svgEl('circle',{cx:x.toFixed(1),cy:y.toFixed(1),r:'13',fill:'none',stroke:'#fc3d21','stroke-width':'1.4'}));
    }
    reticleNodes.push(g);
    pin.hidden=false;pin.style.left=x+'px';pin.style.top=y+'px';
    const bounds=pin.getBoundingClientRect();
    if(bounds.left<8||bounds.right>width-8||bounds.top<8||bounds.bottom>height-8||taken.some(rect=>
     bounds.left<rect.right+8&&bounds.right+8>rect.left&&bounds.top<rect.bottom+8&&bounds.bottom+8>rect.top)){
     pin.hidden=true;continue;
    }
    taken.push(bounds);
    pin.setAttribute('aria-pressed',String(isSel));
   }
   starSvg.replaceChildren(...reticleNodes);
  }
  if(!this.pinsVisible||this.active){
   for(const pin of this.pins.values())pin.hidden=true;
  }else{
   const sorted=LANDMARKS.slice().sort((a,b)=>Number(b.id===this.selected)-Number(a.id===this.selected));
   for(const item of sorted){
    const pin=this.pins.get(item.id)!;
    const xyz=new Vector3(...referencePosition(...item.position)).project(camera);
    const x=(.5+.5*xyz.x)*width,y=(.5-.5*xyz.y)*height;
    if(x<20||x>width-20||y<22||y>height-22||xyz.z>1){pin.hidden=true;continue;}
    pin.hidden=false;pin.style.left=x+'px';pin.style.top=y+'px';
    const bounds=pin.getBoundingClientRect();
    if(bounds.left<8||bounds.right>width-8||taken.some(rect=>
     bounds.left<rect.right+8&&bounds.right+8>rect.left&&bounds.top<rect.bottom+8&&bounds.bottom+8>rect.top)){
     pin.hidden=true;continue;
    }
    taken.push(bounds);pin.setAttribute('aria-pressed',String(item.id===this.selected));
   }
  }
  const fov=camera.fov*Math.PI/180;
  const depth=target?Math.max(1,camera.position.distanceTo(target)):Math.max(1,camera.position.z);
  const pixelsPerImage=REFERENCE_WIDTH*height/(2*Math.tan(fov/2)*depth);
  const pixelsPerArcmin=pixelsPerImage/HEIC0601A_PLATE.fovArcmin;
  const arc=Math.min(10,Math.max(1,Math.floor(104*HEIC0601A_PLATE.fovArcmin/Math.max(1,pixelsPerImage))));
  byId('orion-scale').querySelector('span')!.style.width=Math.max(24,pixelsPerArcmin*arc)+'px';
  byId('orion-scale').querySelector('output')!.textContent=`${arc}′ · 约 ${(arc/HEIC0601A_PLATE.fovArcmin*11.8).toFixed(1)} 光年`;
  this.renderMoonOverlay(width,height,pixelsPerArcmin);
 }
 notice(message:string){
  const host=document.getElementById('notice')!;host.textContent=message;host.hidden=false;
  clearTimeout(this.noticeTimer);this.noticeTimer=window.setTimeout(()=>{host.hidden=true;},3500);
 }
 dispose(){this.dividerLayout.disconnect();this.events.abort();clearTimeout(this.noticeTimer);}
}
export interface UIActions{
 cruise:()=>void;capture:()=>void;quality:(value:Quality)=>void;exposure:(value:number)=>void;stars:(value:number)=>void;
 band:(value:number)=>void;switchBand:()=>void;toggleSplit:()=>void;landmark:(id:LandmarkId,opener?:HTMLElement)=>void;
 zoom:(factor:number)=>void;refresh:()=>void;share:()=>void;
 toggleRuler:(force?:boolean)=>void;clearRuler:()=>void;rulerPreset:(preset:'bar'|'m43')=>void;
 toggleMoonRef:(force?:boolean)=>void;toggleCatalogStars:(force?:boolean)=>void;selectStar:(id:CatalogStarId,opener?:HTMLElement)=>void;
}
