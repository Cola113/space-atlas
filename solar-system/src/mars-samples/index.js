import {atSol, firstSol, lastSol, samples} from './mission.js';
import {assetRoot, mountMap} from './map.js';
import {distance,portraits} from './frames.js';
import {mountPanorama} from './panorama.js';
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
  <h3>同一支管，三台相机</h3>
  <p>全景来自 ${cite(nasa+'pia25736-perseverances-portrait-of-the-sample-depot/','Mastcam-Z · PIA25736')}，NASA/JPL-Caltech/ASU/MSSS。2023 年 1 月 31 日（Sol 693）拍摄，368 张照片拼成自然色全景。这一页只用实拍，未补绘。十个圆窗各自放大原图的一小块，细线另一端才是管子在照片里的位置，不代表地面大小或准确距离。“拉近看这支”会调出原始全景中的高清局部，大部分样本管即使在原图也只有几十像素长。</p>
  <p>落地近照由机械臂上的 WATSON 拍摄。管内是封口前的 ${cite(nasa+'pia26643-the-33-sample-tubes-collected-by-perseverance/','CacheCam · PIA26643')}，NASA/JPL-Caltech。按样本名称匹配，分别裁切，不统一比例。金黄的是管底，不是空气的颜色。没有打开已密封的管子。</p>
  <p>${cite('https://science.nasa.gov/resource/meet-the-mars-samples-roubion-sample-1/','第一次钻取')}留下的 Roubion 是第 4 支投到这里的管子，投放次序不等于采集顺序。最近处的 Amalik 是${cite('https://science.nasa.gov/mission/mars-2020-perseverance/mars-rock-samples/','第三支见证管 WB3')}。</p>
  <h3>车辙与管位是两种记录</h3>
  <p>车辙图的编号指向投管时的车位，不是管子坐标。轨道底图来自 ${cite(archive,'NASA PDS 档案')}，上北下南，每像素 0.25 米，原黑线为车辙。为便于阅读，增强了灰度反差与暖色调。</p>
  <p>金线沿 ${cite('https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_traverse.json','MMGIS 记录')} 推进，圆环停在当天最后一个展示的定位点；无新记录时保留上次位置。首管到末管间累计行驶约 122 米。Sol 693 只到拍摄区附近，未显示后续离场路段。</p>
  <p>管位图为 ${cite(nasa+'pia25682-perseverances-three-forks-sample-depot-map/','NASA/JPL-Caltech · PIA25682')}。圆心为图示管位，标记按图读取，不据此推算经纬度。</p>
  <h3>时间、方向与实拍</h3>
  <p>Sol 为任务火星日，时间为当地平太阳时（LMST）。按 ${cite('https://an.rsl.wustl.edu/help/Content/About%20the%20mission/M20/Return%20sample%20science/Three%20Forks%20Depot.htm','PDS 投放记录')} 逐日回看，不改变太阳系模拟时间。管身方位从封口指向适配套，以正北为 0° 顺时针测量，和照片朝向不同。</p>
  <p>近照裁自 ${cite(nasa+'pia25738-watsons-photomontage-of-mars-sample-depot/','WATSON · PIA25738 图 A')}，NASA/JPL-Caltech/MSSS。样本类型参照 ${cite('https://doi.org/10.1073/pnas.2404255121','PNAS 样本清单')}。“环顾火星地表”的视野为 ${cite('https://science.nasa.gov/resource/perseverances-portrait-of-the-sample-depot/','Mastcam-Z 实拍片段')} 与补绘的拼接，不是管位测量图。</p>`;

const markup = `
  <header class="tf-header">
    <button type="button" class="tf-back tf-icon" aria-label="退出样本库" autofocus>${back}</button>
    <h1 id="tf-title">找火星上的样本管</h1>
    <span class="tf-mission">毅力号实拍 · 杰泽罗陨坑</span>
    <button type="button" class="lab-more-toggle" aria-expanded="false">更多</button>
    <button type="button" class="tf-source" aria-label="资料">${info}<span>资料</span></button>
  </header>
  <section class="tf-find" aria-label="毅力号实拍全景">
    <div class="tf-scene" tabindex="0" role="group" aria-label="拖动全景找样本管，双指或滚轮缩放。键盘方向键平移，加减键缩放，0 复位。">
      <img class="tf-terrain" draggable="false" alt="毅力号望向十支样本管，车辙伸向远方的山丘">
    </div>
    <button type="button" class="tf-locate" aria-pressed="false">
      ${symbol('M20 20l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M7 10h6M10 7v6')}
      <span>拉近看这支</span>
    </button>
    <span class="tf-scene-status" role="status" hidden>全景暂未载入，还能点圆窗看样本</span>
    <div class="tf-scene-tools">
      <button type="button" class="tf-wider" aria-label="缩小全景">${symbol('M5 12h14')}</button>
      <button type="button" class="tf-closer" aria-label="放大全景">${symbol('M12 5v14M5 12h14')}</button>
      <button type="button" class="tf-home" aria-label="取景复位">${expand}<span>找回</span></button>
    </div>
    <span class="tf-cue">拖动画面，点圆窗找样本</span>
  </section>
  <article class="tf-story" aria-label="这支管里有什么">
    <div class="tf-pair">
      <button class="tf-outside" type="button" aria-label="放大落地近照">
        <span>落地近照 ${expand}</span>
      </button>
      <button class="tf-inside" type="button" aria-label="放大管内实拍，和另一支对比">
        <span>管内实拍 ${expand}</span>
      </button>
    </div>
    <div class="tf-answer" aria-live="polite"><h2></h2><p></p></div>
    <div class="tf-browse">
      <button type="button" class="tf-compare">两支比一比 ${open}</button>
      <div>
        <button aria-label="上一支样本" class="tf-previous" type="button">${prev}</button>
        <span class="tf-count"></span>
        <button aria-label="下一支样本" class="tf-following" type="button">${next}</button>
      </div>
    </div>
  </article>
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
      <button type="button" class="tf-photo" aria-label="放大 WATSON 实拍并查看投管记录">
        <span>实拍 ${expand}</span>
      </button>
      <p class="tf-note"></p>
      <div class="tf-facts"></div>
    </div>
    <button type="button" class="tf-ground">环顾火星地表 <span>Sol 693</span>${open}</button>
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

function showPhoto(el,sample,inside=false) {
  const img = new Image();
  img.alt=sample.name+(inside?' 样本管内实拍':' 样本管在火星地面的实拍');
  img.onerror=()=>{
    const label=document.createElement('em');
    label.textContent='实拍暂未载入';
    img.replaceWith(label);
  };
  el.querySelector('img,em')?.remove();
  img.src=inside?assetRoot+'cache-'+sample.number+'.webp':toPhoto(sample);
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

  let map;
  const scene=mountPanorama(root,listen,select,closeUp);
  const tools=$('.lab-more-toggle');
  listen(tools,'click',()=>{
    const open=root.toggleAttribute('data-tools');
    tools.setAttribute('aria-expanded',String(open));
    tools.textContent=open?'回到实拍':'更多';
    if (open) {
      map??=mountMap(root,listen,select);
      map.update(day);
    } else scene.show();
  });
  listen($('.tf-previous'),'click',()=>select(samples.at(day.sample.number-2).sol));
  listen($('.tf-following'),'click',()=>select(samples[day.sample.number%samples.length].sol));
  function select(sol) {
    const before=day;
    day=atSol(sol);
    const {sample,status}=day;
    $('.tf-title').dataset.drop=`Sol ${sample.sol}`;
    if (root.hasAttribute('data-tools')) map.update(day,before?.sol!==day.sol);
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
    scene.update(sample);
    const compareLabel=sample.name==='Roubion'?'对比岩芯':sample.number===7||sample.number===8?'对比沉积岩':'对比空气管';
    $('.tf-compare').firstChild.textContent=compareLabel+' ';
    const {title,story}=portraits[sample.name];
    $('.tf-answer h2').textContent=title;
    $('.tf-answer p').textContent=story;
    showPhoto($('.tf-outside'),sample);
    showPhoto($('.tf-inside'),sample,true);
    $('.tf-title small').textContent=`${String(sample.number).padStart(2,'0')} / 10　${sample.kind}`;
    $('.tf-title h2').textContent=sample.name;
    $('.tf-note').textContent=sample.note;
    $('.tf-facts').innerHTML=facts(sample);
    showPhoto($('.tf-photo'),sample);
  }
  const showMore = (heading,html,mode='')=>{
    more.classList.toggle('tf-comparison',mode==='comparison');
    more.classList.toggle('tf-closeup',mode==='closeup');
    $('#tf-more-title').textContent=heading;
    details.innerHTML=html;
    more.showModal();
    details.scrollTop=0;
    $('.tf-dismiss').focus();
  };
  // Link two real, independently cropped CacheCam frames. Their zoom is
  // synchronized for inspecting texture, never a measurement of grain size.
  function compare() {
    const a=day.sample;
    const sediment=a.number===7||a.number===8;
    const other={Roubion:'Montdenier',Bearwallow:'Skyland',Skyland:'Bearwallow'}[a.name]??'Roubion';
    const b=samples.find(s=>s.name===other);
    const description=sediment?'都是泥沙变成的石头。看一看，哪支管里更容易分清一颗颗沙粒？':
      a.number===10?'见证管里有专门捕捉杂质的材料。空气那支，看得见金色的管底。':
      '金色的是管底，空气本身看不见。另一支里，'+(a.number===3?'沙粒和碎石':'石头')+'把管底挡住了。';
    const pair=[a,b];
    showMore('封口前，往管里看',`
      <div class="tf-microscope">${pair.map(s=>`
        <div><button type="button" aria-label="放大 ${s.name} 管内实拍" aria-pressed="false"></button>
        <b>${s.kind==='大气'?'火星空气':s.kind}</b><span>${s.name}</span></div>`).join('')}</div>
      <p>${description}</p>
      <div class="tf-micro-hint">点照片同时放大，拖动看细节</div>
      <small>CacheCam · NASA/JPL-Caltech · 分别裁切，非等比例</small>`,'comparison');
    const pairView=$('.tf-microscope');
    const lenses=[...pairView.querySelectorAll('button')];
    function aim(el,e) {
      const rect=el.getBoundingClientRect();
      const pos=(n,d)=>Math.max(0,Math.min(100,100*n/d))+'%';
      pairView.style.setProperty('--aim',e.detail===0 && e.type==='click'?'50% 50%':
        pos(e.clientX-rect.left,rect.width)+' '+pos(e.clientY-rect.top,rect.height));
    }
    function magnify(on) {
      pairView.classList.toggle('is-zoomed',on);
      lenses.forEach(el=>el.setAttribute('aria-pressed',String(on)));
      $('.tf-micro-hint').textContent=on?'拖动看细节，再点一下缩小':'点照片同时放大，拖动看细节';
    }
    lenses.forEach((el,i)=>{
      showPhoto(el,pair[i],true);
      let start,dragged=false;
      el.onpointerdown=e=>{
        start=[e.clientX,e.clientY];
        dragged=false;
        el.setPointerCapture(e.pointerId);
      };
      el.onpointermove=e=>{
        if (!start||!el.hasPointerCapture(e.pointerId)) return;
        if (Math.hypot(e.clientX-start[0],e.clientY-start[1])>5) {
          dragged=true; magnify(true); aim(el,e);
        }
      };
      el.onclick=e=>{
        if (dragged&&e.detail) return;
        aim(el,e); magnify(!pairView.classList.contains('is-zoomed'));
      };
    });
  }
  listen($('.tf-compare'),'click',compare);
  listen($('.tf-inside'),'click',compare);
  listen($('.tf-outside'),'click',closeUp);
  listen($('.tf-photo'),'click',showRecord);
  function closeUp() {
    const {sample:s}=day;
    showMore('机械臂拍下的样本管',`
      <figure><figcaption>WATSON · NASA/JPL-Caltech/MSSS</figcaption></figure>
      <p>这是它刚落地的样子。管子长约 18 厘米，跟一支新铅笔差不多。</p>
      <p>拍全景时，相机离它${distance(s)}。</p>`,'closeup');
    showPhoto($('figure'),s);
  }
  function showRecord() {
    const {sample:s}=day;
    showMore(`${s.number} · ${s.name}`,`
      <figure><figcaption>WATSON 实拍 · NASA/JPL-Caltech/MSSS</figcaption></figure>
      <p>${s.kind} · ${s.note}</p>
      <div class="tf-facts">${facts(s)}</div>
      <p>Sol ${s.arrival} 到达，Sol ${s.sol} 投管。管身方位从封口指向适配套，以正北为 0° 顺时针测量。</p>
      <p>投管车位约 ${s.lat.toFixed(5)}° N，${s.lon.toFixed(5)}° E；不是管子的坐标。${cite(nasa+'pia25738-watsons-photomontage-of-mars-sample-depot/','查看完整拼图')}</p>`);
    showPhoto($('figure'),s);
  }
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
    map?.dispose();
    scene.dispose();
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
  select(samples.find(s=>s.name==='Roubion').sol);
  return {dispose, snapshot:()=>({sol:day.sol, station:day.sample.number,drive:day.drive.drive,...(root.hasAttribute('data-tools')?map:scene).snapshot()})};
}

export { observation } from '../observing/samples.js';
