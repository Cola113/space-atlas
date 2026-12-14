// Standalone top-layer viewer. The focus trap, Esc handling and return target
// are native dialogs; no scrolling or keyboard events reach the atlas beneath.
import { PASS } from './orbit.js';
import './station.css';

const path={
  back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  reset:'<path d="M4 10a8.2 8.2 0 1 1 1 7M4 4v6h6"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M10 11h2v6m-2 0h4M12 7v.25"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  play:'<path fill="currentColor" stroke="none" d="M6 4q0-1.5 1.5-.5l13 7.5q1.3 1 0 2l-13 7.5Q6 21.5 6 20Z"/>',
  pause:'<path stroke-width="3.4" d="M8 5v14M16 5v14"/>',
  station:'<g transform="rotate(-15 12 12)"><path d="M4 10h16M2 3h4v14H2zm16 0h4v14h-4zM10 7h4v12h-4zM12 5v2m0 12v2M8 15h8M2 7h4m12 0h4M2 13h4m12 0h4"/></g>',
  window:'<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="6.6"/><path d="M6 15q5-4 12-3M12 9h.05M10 10h.05"/>',
  dawn:'<path d="M2 17h20M5 20h14M7 16a5 5 0 0 1 10 0M12 4v4M4 7l2.5 2.5M20 7l-2.5 2.5M2 12l2 .8M22 12l-2 .8"/>',
  city:'<path d="M2 20h20M4 20v-7h5v7m0-4h5v4m0 0V9h6v11M17 6v3M7 3l.8 3.2L11 7l-3.2.8L7 11l-.8-3.2L3 7l3.2-.8Z"/><path d="M17 12h.1M17 15h.1M6.5 16h.1"/>',
};
export const icon=id=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round">${path[id]}</svg>`;
const button=(id,label,content,extra='')=>`<button type="button" data-tg="${id}" title="${label}" aria-label="${label}" ${extra}>${content}</button>`;
const cite=(label,link)=>`<a href="${link}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
export function createStationUI(){
  const dialog=document.createElement('dialog');
  dialog.className='tg-orbit';
  dialog.setAttribute('aria-labelledby','tg-title');
  dialog.innerHTML=`
    <canvas data-tg="viewport" tabindex="0" aria-label="天宫三维视图。拖动旋转，滚轮或双指缩放，点空间站进入舷窗。"></canvas>
    <div class="tg-heading">
      ${button('back','返回地球',icon('back'),'autofocus')}
      <div class="tg-identity">
        <strong id="tg-title">天宫空间站</strong>
        <span>2026.12.14 · 预报轨道演示</span>
      </div>
      ${button('reset','回到白昼全景',icon('reset'))}
      ${button('info','观测资料',icon('info'),'aria-haspopup="dialog"')}
    </div>
    <div data-tg="message" role="status" hidden></div>
    <div class="tg-controls">
      <div class="tg-playback">
        <div class="tg-time">
          <time data-tg="clock"></time>
          <span>北京时间</span>
          <span class="tg-dot"></span>
          <span data-tg="location"></span>
          <span data-tg="height"></span>
        </div>
        <div class="tg-scrub">
          ${button('play','播放',icon('play'))}
          <input data-tg="timeline" type="range" aria-label="拖动查看一圈轨道" aria-valuemin="0"
            step="1" min="0" max="${PASS.duration}" />
          ${button('speed','切换速度','1×')}
        </div>
      </div>
      <div class="tg-views">
        ${button('view','进舷窗',icon('window')+'<span>进舷窗</span>')}
        ${button('dawn','看日出',icon('dawn')+'<span>看日出</span>')}
        ${button('city','看灯火',icon('city')+'<span>看灯火</span>')}
      </div>
    </div>
    <dialog class="tg-details" data-tg="details" aria-labelledby="tg-about">
      <div class="tg-detail-head">
        <h2 id="tg-about">这趟飞行</h2>
        ${button('dismiss','关闭观测资料',icon('close'))}
      </div>
      <div class="tg-reading">
        <p>天宫绕地球一圈约 <strong>92 分钟</strong>。地面已经入夜，近 400 公里高的空间站却可能还晒着太阳。去看长三角的灯火，再切到舱外，留意舱体和太阳翼。</p>
        <h3>轨迹从哪儿来？</h3>
        <p>采用中国载人航天工程办公室公布的 2026 年 12 月 14 日轨道预报，在相邻状态之间插值。这里从北京时间 16:41 到 18:13，起点和终点都是从北向南穿过赤道的时刻。拖动时间不会改变图鉴的日期。</p>
        <h3>看到的是什么？</h3>
        <p>按天和、问天、梦天组成的 T 字构型建模。飞船组合、姿态、太阳翼转动、舷窗、云层和光效为演示，不是实时画面。地表参考 NASA 蓝色弹珠与 Solar System Scope 底图，灯火来自 2016 年夜光合成图。高度以平均地球半径估算。</p>
        <div class="tg-citations">
          ${cite('空间站轨道参数','https://www.cmse.gov.cn/gfgg/zgkjzgdcs/')}
          ${cite('天宫实拍参考','https://www.cmse.gov.cn/dmt/tj/tkyxz/202311/t20231127_54719.html')}
          ${cite('NASA 地表','https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/')}
          ${cite('NASA 夜灯','https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/')}
          ${cite('地图与云层许可','https://www.solarsystemscope.com/textures/')}
          ${cite('HYG 星表许可','/solar-system/sky/README.md')}
        </div>
      </div>
    </dialog>`;
  const elements=Object.fromEntries([...dialog.querySelectorAll('[data-tg]')].map(el=>[el.dataset.tg,el]));
  const at=time=>((time-PASS.start)/PASS.duration*100)+'%';
  elements.timeline.style.setProperty('--sunrise',at(PASS.dawn));
  elements.timeline.style.setProperty('--sunset',at(PASS.dusk));
  return {dialog,...elements,title:dialog.querySelector('#tg-title')};
}
