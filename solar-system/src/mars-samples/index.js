import {atSol, firstSol, lastSol, samples} from './mission.js';
import {assetRoot, mountMap} from './map.js';
import './style.css';

const symbol = d=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" aria-hidden="true"><path d="${d}"/></svg>`;
const prev = symbol('M15 5l-7 7 7 7');
const next = symbol('M9 5l7 7-7 7');
const back = symbol('M20 12H4m7-7-7 7 7 7');
const open = symbol('M4 20 20 4M7 4h13v13');
const close = symbol('M5 5l14 14M19 5 5 19');
const info = symbol('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 7.8v.1');
const expand = symbol('M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6');
const position = sol=>(sol-firstSol)/(lastSol-firstSol)*100+'%';
const pct = sol=>`left:${position(sol)}`;
const toPhoto = s=>assetRoot+`watson-${s.number}.webp`;
const nasa = 'https://www.jpl.nasa.gov/images/';
const archive = 'https://pds-geosciences.wustl.edu/missions/mars2020/three_forks_depot.htm';
const cite = (href,label)=>`<a href="${href}" target="_blank" rel="noreferrer">${label} ↗</a>`;

const sources = `
  <p>2022 年 12 月 21 日至 2023 年 1 月 28 日，毅力号在杰泽罗陨坑的三岔口留下十支备用样本管。它们分散摆放，相距约 5 至 15 米，给未来可能的回收工作留出空间。</p>
  <h3>车辙与管位是两种记录</h3>
  <p>车辙图的编号指向投管时的车位，不是管子坐标。轨道底图来自 ${cite(archive,'NASA PDS 档案')}，上北下南，每像素 0.25 米，原黑线为车辙。为便于阅读，增强了灰度反差与暖色调。</p>
  <p>金线沿 ${cite('https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_traverse.json','MMGIS 记录')} 推进，圆环停在当天最后一个展示的定位点；无新记录时保留上次位置。首管到末管间累计行驶约 122 米。Sol 693 只到拍摄区附近，未显示后续离场路段。</p>
  <p>管位图为 ${cite(nasa+'pia25682-perseverances-three-forks-sample-depot-map/','NASA/JPL-Caltech · PIA25682')}。圆心为图示管位，标记按图读取，不据此推算经纬度。</p>
  <h3>时间、方向与实拍</h3>
  <p>Sol 为任务火星日，时间为当地平太阳时（LMST）。按 ${cite('https://an.rsl.wustl.edu/help/Content/About%20the%20mission/M20/Return%20sample%20science/Three%20Forks%20Depot.htm','PDS 投放记录')} 逐日回看，不改变太阳系模拟时间。管身方位从封口指向适配套，以正北为 0° 顺时针测量，和照片朝向不同。</p>
  <p>近照裁自 ${cite(nasa+'pia25738-watsons-photomontage-of-mars-sample-depot/','WATSON · PIA25738 图 A')}，NASA/JPL-Caltech/MSSS。样本类型参照 ${cite('https://doi.org/10.1073/pnas.2404255121','PNAS 样本清单')}。地表视野为 ${cite('https://science.nasa.gov/resource/perseverances-portrait-of-the-sample-depot/','Mastcam-Z 实拍片段')} 与补绘的拼接，不是管位测量图。</p>`;

const markup = `
  <header class="tf-header">
    <button type="button" class="tf-back tf-icon" aria-label="退出样本库" autofocus>${back}</button>
    <h1 id="tf-title">火星样本库</h1>
    <span class="tf-mission">杰泽罗陨坑 · 毅力号<b>PERSEVERANCE</b></span>
    <button type="button" class="lab-more-toggle" aria-expanded="false">更多</button>
    <button type="button" class="tf-source">${info}<span>资料</span></button>
  </header>
  <section class="tf-map" aria-label="三岔口地图">
    <div class="tf-viewport" tabindex="0" role="group" aria-label="拖动地图，滚轮或双指缩放。键盘方向键平移，加减键缩放，0 复位。">
      <div class="tf-sheet" aria-hidden="true"><svg viewBox="0 0 720 800"></svg></div>
      <div class="tf-rover" aria-hidden="true"></div>
    </div>
    <div class="tf-mode" role="group" aria-label="地图图层">
      <button type="button" data-map="route">车辙</button>
      <button type="button" data-map="tube">管位原图</button>
    </div>
    <div class="tf-position">毅力号车位 · 近似<b></b></div>
    <div class="tf-north" aria-hidden="true">N<svg viewBox="0 0 16 22"><path d="M8 0L1 21l7-5" fill="currentColor"/><path d="M8 0l7 21-7-5" fill="currentColor" opacity=".48"/></svg></div>
    <div class="tf-tools">
      <button type="button" class="tf-icon tf-zoom-in" aria-label="放大地图">${symbol('M12 5v14M5 12h14')}</button>
      <button type="button" class="tf-icon tf-zoom-out" aria-label="缩小地图">${symbol('M5 12h14')}</button>
      <button type="button" class="tf-icon tf-fit" aria-label="地图复位">${expand}</button>
    </div>
    <div class="tf-legend">
      <span class="tf-scale"></span>
      <span class="tf-guide"><i></i>毅力号<span></span>编号是投管车位</span>
      <span class="tf-guide-tube">圆心是管位 · NASA/JPL-Caltech</span>
    </div>
    <div class="tf-map-status" role="status" hidden></div>
  </section>
  <article class="tf-card" aria-label="最近一次留样">
    <div class="tf-record">
      <div class="tf-title"><small></small><h2></h2></div>
      <div class="tf-discovery" aria-live="polite"><span></span><b></b></div>
      <button type="button" class="tf-photo" aria-label="放大 WATSON 实拍并查看投管记录">
        <span>实拍 ${expand}</span>
      </button>
      <div class="tf-browse">
        <button aria-label="上一支样本" type="button">${prev}</button>
        <span></span>
        <button aria-label="下一支样本" type="button">${next}</button>
      </div>
      <p class="tf-note"></p>
      <div class="tf-facts"></div>
    </div>
    <button type="button" class="tf-ground">去火星地面 <span>Sol 693</span>${open}</button>
  </article>
  <footer class="tf-footer">
    <div class="tf-current"><strong></strong><span role="status"></span></div>
    <button type="button" class="tf-prev tf-icon" aria-label="上一支">${prev}</button>
    <div class="tf-time">
      <div class="tf-rail" aria-hidden="true">
        <div></div>${samples.map(s=>`<i style="${pct(s.sol)}"></i>`).join('')}
      </div>
      <input type="range" min="${firstSol}" max="${lastSol}" step="1" aria-label="任务火星日">
      <div class="tf-captions"><span>Sol ${firstSol}</span><span>拖动火星日</span><span>Sol ${lastSol}</span></div>
    </div>
    <button type="button" class="tf-next tf-icon" aria-label="下一支">${next}</button>
  </footer>
  <dialog class="tf-more" aria-labelledby="tf-more-title">
    <header><h2 id="tf-more-title"></h2>
      <button type="button" class="tf-dismiss tf-icon" aria-label="收起详情">${close}</button>
    </header>
    <div></div>
  </dialog>`;


function facts(sample) {
  return `<div><small>投放时刻 · LMST</small><b>Sol ${sample.sol} · ${sample.lmst.slice(0,8)}</b></div>
    <div><small>管身方位</small><b><svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="9" stroke="currentColor" fill="none" opacity=".55"/>
      <path d="M10 3l-3 8h2v5h2v-5h2Z" transform="rotate(${sample.bearing} 10 10)" fill="currentColor"/>
    </svg>${sample.bearing}°</b></div>`;
}

function showPhoto(el,sample) {
  const img = new Image();
  img.alt=sample.name+' 样本管在火星地面的实拍';
  img.onerror=()=>{
    const label=document.createElement('em');
    label.textContent='实拍暂未载入';
    img.replaceWith(label);
  };
  el.querySelector('img,em')?.remove();
  img.src=toPhoto(sample);
  el.prepend(img);
}

export function openMarsSamples({signal, onClose, solar}={}) {
  if (signal?.aborted) return {dispose(){}};
  const events = new AbortController();
  const listen = (target,name,fn,opts={})=>target.addEventListener(name,fn,{...opts,signal:events.signal});
  const root=document.createElement('dialog');
  root.className='tf-depot';
  root.setAttribute('aria-labelledby','tf-title');
  root.innerHTML=markup;
  const $=selector=>root.querySelector(selector);
  const range=$('input');
  const more=$('.tf-more');
  const details=$('.tf-more > div');
  let day;
  document.body.append(root);
  root.showModal();

  const tools=$('.lab-more-toggle');
  listen(tools,'click',()=>{
    const open=root.toggleAttribute('data-tools');
    tools.setAttribute('aria-expanded',String(open));
    tools.textContent=open?'收起':'更多';
  });
  listen($('.tf-browse button:first-child'),'click',()=>select(samples.at(day.sample.number-2).sol));
  listen($('.tf-browse button:last-child'),'click',()=>select(samples[day.sample.number%samples.length].sol));
  const map=mountMap(root,listen,select);
  function select(sol) {
    const before=day;
    day=atSol(sol);
    const {sample,status}=day;
    $('.tf-title').dataset.drop=`Sol ${sample.sol}`;
    map.update(day,before?.sol!==day.sol);
    root.dataset.sol=day.sol;
    range.value=day.sol;
    range.setAttribute('aria-valuetext',`Sol ${day.sol}，${status}`);
    $('.tf-rail div').style.width=position(day.sol);
    $('.tf-rail').querySelectorAll('i').forEach((tick,i)=>tick.classList.toggle('is-done',samples[i].sol<=day.sol));
    $('.tf-current strong').textContent=`Sol ${day.sol}`;
    $('.tf-current span').textContent=status;
    $('.tf-prev').disabled=day.sol===firstSol;
    $('.tf-next').disabled=day.sol===lastSol;
    $('.tf-next').setAttribute('aria-label',sample===samples.at(-1)?'前往回望日':'下一支');
    if (before?.sample===sample) return;
    root.dataset.labPlayState=String(sample.number);
    $('.tf-discovery span').textContent=sample.number;
    $('.tf-discovery b').textContent=sample.kind;
    $('.tf-browse span').textContent=`${sample.number} / ${samples.length}`;
    $('.tf-title small').textContent=`${String(sample.number).padStart(2,'0')} / 10　${sample.kind}`;
    $('.tf-title h2').textContent=sample.name;
    $('.tf-note').textContent=sample.note;
    $('.tf-facts').innerHTML=facts(sample);
    showPhoto($('.tf-photo'),sample);
  }
  const showMore = (heading,html)=>{
    $('#tf-more-title').textContent=heading;
    details.innerHTML=html;
    more.showModal();
    details.scrollTop=0;
    $('.tf-dismiss').focus();
  };
  listen($('.tf-photo'),'click',()=>{
    const {sample:s}=day;
    showMore(`${s.number} · ${s.name}`,`
      <figure><figcaption>WATSON 实拍 · NASA/JPL-Caltech/MSSS</figcaption></figure>
      <p>${s.kind} · ${s.note}</p>
      <div class="tf-facts">${facts(s)}</div>
      <p>Sol ${s.arrival} 到达，Sol ${s.sol} 投管。管身方位从封口指向适配套，以正北为 0° 顺时针测量。</p>
      <p>投管车位约 ${s.lat.toFixed(5)}° N，${s.lon.toFixed(5)}° E；不是管子的坐标。${cite(nasa+'pia25738-watsons-photomontage-of-mars-sample-depot/','查看完整拼图')}</p>`);
    showPhoto($('figure'),s);
  });
  listen($('.tf-source'),'click',()=>showMore('资料与读图',sources));
  listen($('.tf-dismiss'),'click',()=>more.close());
  listen(more,'cancel',e=>e.stopPropagation());
  listen(more,'click',e=>{
    const r=more.getBoundingClientRect();
    if (e.target===more&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)) more.close();
  });
  listen(range,'input',()=>select(+range.value));
  listen($('.tf-prev'),'click',()=>select(samples.findLast(s=>s.sol<day.sol)?.sol??firstSol));
  listen($('.tf-next'),'click',()=>select(samples.find(s=>s.sol>day.sol)?.sol??lastSol));
  listen($('.tf-ground'),'click',()=>solar.openSurface('mars-three-forks'));
  $('.tf-ground').hidden=typeof solar?.openSurface!=='function';
  listen(root,'keydown',e=>e.stopPropagation());
  function dispose() {
    if (events.signal.aborted) return;
    events.abort();
    map.dispose();
    if (more.open) more.close();
    root.close();
    root.remove();
  }
  function closeLab() {
    if (events.signal.aborted) return;
    dispose();
    onClose?.();
  }
  listen($('.tf-back'),'click',closeLab);
  listen(root,'cancel',e=>{if (e.target===root) {e.preventDefault();closeLab();}});
  listen(root,'close',e=>{if (e.target===root) closeLab();});
  if (signal) listen(signal,'abort',dispose,{once:true});
  select(samples.at(-1).sol);
  return {dispose, snapshot:()=>({sol:day.sol, station:day.sample.number,drive:day.drive.drive,...map.snapshot()})};
}
