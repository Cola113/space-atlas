import './saturn-rings.css';
import { createIceLens } from './rings-grains.js';
import {
  INITIAL, INNER, OUTER, SPAN, MAX_ZOOM, PRESETS, SOURCE,
  frame, clamp, readStar, sampleDomain,
} from './rings-experiment.js';
import { createRingView, drawStrip } from './rings-view.js';
import { chartX, drawChart, km, percent, wirePlot } from './rings-plot.js';

const icon = path => '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
const info = icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.2"/>');
const reset = icon('<path d="M3 11a9 9 0 1 1 2.7 7M3 4v7h7"/>');
const close = icon('<path d="M5 5l14 14M5 19L19 5"/>');

const html = `
  <section class="oc-stage">
    <canvas class="oc-space" aria-hidden="true"></canvas>
    <div class="oc-drag" tabindex="0" role="slider" aria-label="星点半径，左右键每次一公里，上下键调仰角" aria-valuemin="${INNER}" aria-valuemax="${OUTER}">
      <div class="oc-guide"></div>
      <div class="oc-reticle"><i></i><b></b></div>
    </div>
    <header class="oc-head">
      <div>
        <div class="oc-eyebrow"><b>CASSINI <em>/</em> UVIS </b><span>掩星模拟</span></div>
        <h2 id="oc-title">星光穿过土星环</h2>
        <p>横拖星点穿过环带，竖拖改变仰角</p>
      </div>
      <div class="oc-actions">
        <button type="button" class="lab-more-toggle" data-action="tools" aria-expanded="false">更多</button>
        <button type="button" data-action="info" aria-label="原理与数据" title="原理与数据">${info}</button>
        <button type="button" data-action="reset" aria-label="恢复初始视图" title="恢复初始视图">${reset}</button>
        <button type="button" data-action="close" aria-label="退出土星环实验" title="退出">${close}</button>
      </div>
    </header>
    <div class="oc-choices">
      <button type="button" data-ring="B 环" aria-label="环带 · B 环"><i aria-hidden="true"></i>环带</button>
      <button type="button" data-ring="恩克缝" aria-label="缝隙 · 恩克缝"><i aria-hidden="true"></i>缝隙</button>
    </div>
    <button type="button" class="oc-lens">
      <span class="oc-loupe"><canvas width="480" height="480" aria-hidden="true"></canvas></span>
      <span class="oc-cause"><small>冰块放大示意</small><b></b><span></span></span>
    </button>
    <div class="oc-readout">
      <div class="oc-light"><strong></strong><em>%</em><span>星光透过率</span></div>
      <div class="oc-metrics"><b></b><span></span></div>
    </div>
    <label class="oc-angle">
      <span>视线仰角 <output></output></span>
      <input type="range" min="5" max="90" step="0.1" aria-label="视线与环面的夹角">
    </label>
    <small class="oc-fallback" hidden>无 3D 视图 · 不透明度示意</small>
  </section>
  <section class="oc-panel" aria-label="土星环透光率剖面">
    <div class="oc-row">
      <div class="oc-spots">
        <button type="button" data-spot="-1">全环</button>
        ${PRESETS.map((p,i)=>`<button type="button" data-spot="${i}">${p.label}</button>`).join('')}
      </div>
      <div class="oc-scale">
        <button type="button" data-action="out" aria-label="缩小剖面">−</button>
        <output></output>
        <button type="button" data-action="in" aria-label="放大剖面">+</button>
      </div>
    </div>
    <div class="oc-graph">
      <canvas role="slider" aria-label="透光率剖面，左右键选择半径" tabindex="0" aria-valuemin="${INNER}" aria-valuemax="${OUTER}"></canvas>
      <i class="oc-line"><b></b></i>
    </div>
    <div class="oc-legend"><span>星光透过率 · 1 km 采样</span><span>距土星中心 / km</span></div>
  </section>
  <dialog class="oc-help" aria-labelledby="oc-about">
    <header><h3 id="oc-about">星光去了哪里？</h3><button type="button" aria-label="关闭原理与数据">${close}</button></header>
    <div>
      <p>星点在环的背后。环粒子会挡住或散射星光；视线越贴近环面，穿过的颗粒通常越多。试试保持星点位置不变，只拖动仰角。</p>
      <p>圆窗把环里的冰块放大，示意星光为什么忽明忽暗。光晕亮度取决于同一透过率，冰块的形状、数量、大小和排列不是实测。点圆窗，在密集的 B 环与恩克缝之间切换。</p>
      <p>透过率指未被散射的直射光比例。薄环模型取 <strong>T = exp(−τ / sin B)</strong>，τ 是法向光学厚度，B 是视线与环面的夹角。曲线为屏幕每列的均值，淡线保留列内范围；读数取所选的 1 公里格点。</p>
      <p>光学厚度来自卡西尼 UVIS 观测半人马座 β 的出掩记录（2008 年第 210 天，仰角 66.7°，110–190 nm）。原观测含两颗星的光。这里用一颗虚拟星改变角度，不是原始光变回放。真实环的团块、方位和波段也会影响结果。</p>
      <p>负值或坏点按相邻值插补。低于档案检测下限或达到单点检测上限时，读数仅供示意。星点大小、曝光和明暗对比经过增强，照明方向为示意，不等同于仪器亮度。图中只显示 C 环起至 F 环的剖面。</p>
      <p>滚轮、双指或 ± 放大缩小。方向键左右移动 1 km（按住 Shift 加速），上下改变仰角。</p>
      <a href="${SOURCE.url.replace('.TAB','.LBL')}" target="_blank" rel="noopener noreferrer">NASA PDS · Cassini UVIS 原始档案 ↗</a>
    </div>
  </dialog>`;

export function openSaturnRings({ signal, onClose }) {
  signal?.throwIfAborted();
  const d = document.createElement('dialog');
  d.className = 'oc-lab';
  d.id = 'saturn-rings';
  d.setAttribute('aria-labelledby','oc-title');
  d.innerHTML = html;
  const q = sel => d.querySelector(sel);
  const plot = q('.oc-graph canvas'), hit = q('.oc-drag'), line = q('.oc-line');
  const theta = q('.oc-angle input'), help = q('.oc-help');
  let canvas = q('.oc-space');
  const ctl = new AbortController();
  const listen = (node,event,fn) => node.addEventListener(event,fn,{signal:ctl.signal});
  let state = { ...INITIAL }, view, raf=0, dirty=true, frames=0, draws=0, observer;
  const previous = document.activeElement;
  const choices=[...d.querySelectorAll('[data-ring]')].map(button=>{
    const {radius}=PRESETS.find(p=>p.label===button.dataset.ring);
    listen(button,'click',()=>{
      set(sampleDomain({...state,radius},1));
      // Only a tap gets a short optical refocus. Dragging stays 1:1.
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        q('.oc-loupe canvas').animate([{ transform:'scale(1.18)' },{ transform:'scale(1)' }],
          { duration:340, easing:'cubic-bezier(.2,.8,.3,1)' });
      }
    });
    return {button,radius};
  });
  const lens=q('.oc-lens'), lensCaption=q('.oc-cause b'), lensReading=q('.oc-cause span');
  const illustrate=createIceLens(lens.querySelector('canvas'));
  // Selecting the magnified view compares the current position with
  // whichever of the two presets gives the stronger visual contrast.
  listen(lens,'click',()=>{
    const dark=readStar(state.radius,state.elevation).transmission<.35;
    choices[dark?1:0].button.click();
  });
  const schedule = () => {
    if (!raf && !ctl.signal.aborted) raf=requestAnimationFrame(paint);
  };
  const refresh = () => { dirty=true; schedule(); };
  function set(next) {
    const span=SPAN/next.zoom;
    next.radius=clamp(Math.round(next.radius),Math.ceil(next.left),Math.floor(next.left+span));
    if (next.elevation!==state.elevation || next.left!==state.left || next.zoom!==state.zoom) dirty=true;
    state=next;
    schedule();
  }
  function diagram() {
    if (ctl.signal.aborted) return;
    const old = view;
    view=null;
    old?.dispose();
    const fresh=canvas.cloneNode(false);
    canvas.replaceWith(fresh);
    canvas=fresh;
    q('.oc-fallback').hidden=false;
    refresh();
  }
  function paint() {
    raf=0;
    const width=canvas.clientWidth, height=canvas.clientHeight;
    if (!width || !height || ctl.signal.aborted) return;
    const {radius,elevation,zoom}=state;
    const axis=frame(state,width,height);
    const star=readStar(radius,elevation);
    const t=star.transmission;
    d.dataset.labPlayState=String(radius);
    if (!d.hasAttribute('data-tools')) {
      illustrate(t,radius);
      const caption=t<.02?'几乎全被挡住':'星光穿过冰隙';
      const amount='透光率 '+percent(t)+'%';
      if (lensReading.textContent!==amount) lensReading.textContent=amount;
      if (lensCaption.textContent!==caption) {
        lensCaption.textContent=caption;
        lens.setAttribute('aria-label',caption+'，拖动恒星或点按对比另一处的冰块（放大示意）');
      }
    }
    d.toggleAttribute('data-zoomed',zoom>1);
    for (const choice of choices) {
      const {button}=choice;
      button.classList.toggle('lab-play-target',radius!==choice.radius);
      button.setAttribute('aria-pressed',String(radius===choice.radius));
      if (dirty) {
        const x=axis.xAt(choice.radius);
        button.style.left=x+'px';
        button.style.top=axis.yAt(x)+'px';
        button.style.setProperty('--star',String(Math.sqrt(readStar(choice.radius,elevation).transmission)));
      }
    }
    const dpr=Math.min(window.devicePixelRatio || 1,2,Math.sqrt(2500000/(width*height)));
    if (dirty) {
      dirty=false;
      draws++;
      if (view) {
        try {
          if (!view.draw(state,axis,width,height,dpr)) diagram();
        } catch {
          diagram();
        }
      }
      if (!view) drawStrip(canvas,state,axis,width,height,dpr);
      if (plot.clientWidth) drawChart(plot,state,dpr);
      q('.oc-scale output').textContent = Number(zoom.toFixed(zoom < 10 ? 1 : 0))+'×';
      q('[data-action="out"]').disabled=zoom<=1;
      q('[data-action="in"]').disabled=zoom>=MAX_ZOOM;
      theta.value = String(elevation);
      theta.style.setProperty('--angle',(elevation-5)*100/85+'%');
      q('.oc-angle output').textContent=elevation+'°';
      const guide=q('.oc-guide');
      guide.style.left=axis.startX+'px';
      guide.style.top=axis.yAt(axis.startX)+'px';
      guide.style.width=(axis.endX-axis.startX)*Math.hypot(1,axis.slope)+'px';
      guide.style.transform='rotate('+Math.atan(axis.slope)+'rad)';
    }
    for (const el of d.querySelectorAll('[data-spot]')) {
      const p=PRESETS[+el.dataset.spot];
      const active=p ? zoom===p.zoom && Math.abs(radius-p.radius)<=1 : zoom===1;
      el.setAttribute('aria-pressed',String(active));
    }
    const x=axis.xAt(radius),reticle=q('.oc-reticle');
    reticle.style.transform='translate('+x+'px,'+axis.yAt(x)+'px)';
    reticle.style.setProperty('--shine',String(Math.sqrt(t)));
    line.style.left=chartX(state,plot.clientWidth)+'px';
    line.firstElementChild.style.top=(100-100*t)+'%';
    q('.oc-light strong').textContent=percent(t);
    q('.oc-metrics b').textContent=star.name+' · '+km(radius)+' km';
    q('.oc-metrics span').textContent='光学厚度 '+star.depth.toFixed(3)+' · '+star.note;
    q('.oc-metrics span').toggleAttribute('data-limit',star.note!=='实测剖面');
    for (const element of [hit,plot]) {
      element.setAttribute('aria-valuenow',radius);
      element.setAttribute('aria-valuetext',star.name+'，'+radius+' 公里，透过率 '+percent(t)+'%');
    }
    frames++;
  }
  function dispose() {
    if (ctl.signal.aborted) return;
    ctl.abort();
    cancelAnimationFrame(raf);
    observer?.disconnect();
    view?.dispose();
    if (help.open) help.close();
    if (d.open) d.close();
    d.remove();
    if (previous?.isConnected) previous.focus({preventScroll:true});
  }
  function exit() {
    if (ctl.signal.aborted) return;
    dispose();
    onClose();
  }
  document.body.append(d);
  try {
    d.showModal();
    listen(d,'cancel',e=>{e.preventDefault();exit();});
    listen(d,'close',exit);
    listen(d,'keydown',e=>e.stopPropagation());
    listen(help,'cancel',e=>{e.preventDefault();e.stopPropagation();help.close();});
    listen(q('.oc-help button'),'click',()=>help.close());
    listen(d,'click',e=>{
      const button=e.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-spot')) {
        const p=PRESETS[+button.dataset.spot];
        if (p) set(sampleDomain({ ...state,radius:p.radius },p.zoom));
        else set(sampleDomain(state,1));
        return;
      }
      switch (button.dataset.action) {
        case 'in': set(sampleDomain(state,state.zoom*2)); break;
        case 'out': set(sampleDomain(state,state.zoom/2)); break;
        case 'close': exit(); break;
        case 'reset': set({ ...INITIAL }); break;
        case 'info': help.showModal(); break;
        case 'tools': {
          const open=d.toggleAttribute('data-tools');
          button.setAttribute('aria-expanded',String(open));
          button.textContent=open?'收起':'更多';
          refresh();
          break;
        }
      }
    });
    listen(theta,'input',()=>set({ ...state,elevation:theta.valueAsNumber }));
    wirePlot(hit,true,()=>state,set,ctl.signal);
    wirePlot(plot,false,()=>state,set,ctl.signal);
    if (signal) listen(signal,'abort',dispose);
    try { view=createRingView(canvas,refresh,ctl.signal); } catch { view=null; }
    if (view) listen(canvas,'webglcontextlost',e=>{ e.preventDefault(); if (view) diagram(); });
    else diagram();
    observer=new ResizeObserver(refresh);
    observer.observe(hit);
    observer.observe(plot);
    schedule();
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    dispose,
    snapshot: () => ({
      ...state, ...readStar(state.radius,state.elevation), frames, draws,
      view:view ? 'rings':'strip', texture:view?.hasMap() ?? false,
    }),
  };
}

export { observation } from '../observing/rings.js';
